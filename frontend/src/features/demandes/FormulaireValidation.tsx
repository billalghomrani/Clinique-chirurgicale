import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import Button from '../../components/Button'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatNombre } from '../../format'
import { quantiteLisible, uniteAuPluriel } from '../achats/quantites'
import { CLES_DEMANDES, validerDemande, type DemandeDto, type LigneDemandeDto, type MotifAccord } from './api'

type Accord = { quantite: number; motif: MotifAccord | ''; motifTexte: string }

const MOTIFS: MotifAccord[] = ['STOCK_INSUFFISANT', 'RUPTURE', 'AUTRE']

/** Erreur d'une ligne, ou null si elle peut partir telle quelle. */
function erreurLigne(l: LigneDemandeDto, a: Accord): 'quantite' | 'depasse' | 'motif' | 'motifTexte' | null {
  if (!Number.isInteger(a.quantite) || a.quantite < 0) return 'quantite'
  if (a.quantite > l.quantiteDemandee) return 'depasse'
  if (a.quantite < l.quantiteDemandee && a.motif === '') return 'motif'
  if (a.quantite < l.quantiteDemandee && a.motif === 'AUTRE' && a.motifTexte.trim() === '') return 'motifTexte'
  return null
}

/** Décision du pharmacien : une quantité accordée par ligne (la demandée par défaut), et pourquoi moins. */
export default function FormulaireValidation({ demande: d }: { demande: DemandeDto }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [accords, setAccords] = useState<Record<number, Accord>>(() =>
    Object.fromEntries(d.lignes.map((l) => [l.id, { quantite: l.quantiteDemandee, motif: '', motifTexte: '' }])),
  )
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const erreurs = d.lignes.map((l) => erreurLigne(l, accords[l.id]))
  const rienAccorde = d.lignes.every((l) => accords[l.id].quantite === 0)
  const bloque = envoi || erreurs.some((e) => e !== null) || rienAccorde

  const modifier = (id: number, champs: Partial<Accord>) => setAccords({ ...accords, [id]: { ...accords[id], ...champs } })

  async function valider() {
    setEnvoi(true)
    setErreur(null)
    try {
      const validee = await validerDemande(d.id, {
        lignes: d.lignes.map((l) => {
          const a = accords[l.id]
          const moins = a.quantite < l.quantiteDemandee
          return {
            ligneId: l.id,
            quantiteAccordee: a.quantite,
            motif: moins && a.motif !== '' ? a.motif : null,
            motifTexte: moins && a.motif === 'AUTRE' ? a.motifTexte.trim() : null,
          }
        }),
      })
      client.setQueryData(CLES_DEMANDES.detail(d.id), validee)
      await client.invalidateQueries({ queryKey: CLES_DEMANDES.tout })
      toast.succes(t('demandesPharmacies.validee', { numero: d.numero }))
    } catch (err) {
      setErreur(err)
      // La demande a changé entre-temps (annulée, refusée, validée ailleurs) : on la recharge.
      if (err instanceof ApiError && err.code === 'DEMANDE_STATUT_INVALIDE') {
        await client.invalidateQueries({ queryKey: CLES_DEMANDES.detail(d.id) })
      }
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <section className="panneau" aria-labelledby="demande-validation">
      <h2 id="demande-validation" className="panneau-titre">
        {t('demandesPharmacies.validation.titre')}
      </h2>
      <p className="demande-intro">{t('demandesPharmacies.validation.intro')}</p>
      <div className="table-conteneur">
        <table className="table table-demande">
          <caption className="visually-hidden">{t('demandesPharmacies.validation.titre')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('demandes.produit')}</th>
              <th scope="col" className="fin">
                {t('demandes.demande')}
              </th>
              <th scope="col" className="fin">
                {t('demandes.stockCentral')}
              </th>
              <th scope="col">{t('demandesPharmacies.validation.quantiteAccordee')}</th>
            </tr>
          </thead>
          <tbody>
            {d.lignes.map((l, i) => {
              const a = accords[l.id]
              const err = erreurs[i]
              const lisible = (n: number) => quantiteLisible(t, n, l.unitesParBoite, l.uniteBase)
              const moins = Number.isInteger(a.quantite) && a.quantite < l.quantiteDemandee
              return (
                <tr key={l.id}>
                  <td>
                    <div className="cellule-produit">
                      <strong>{l.produitNom}</strong>
                      <span>
                        <span className="code">{l.produitCode}</span>
                        {l.formeDosage ? `, ${l.formeDosage}` : ''}
                      </span>
                    </div>
                  </td>
                  <td className="fin">
                    {lisible(l.quantiteDemandee)}
                    {l.unitesParBoite > 1 && (
                      <span className="sous-texte">
                        {formatNombre(l.quantiteDemandee)} {uniteAuPluriel(l.uniteBase, l.quantiteDemandee)}
                      </span>
                    )}
                  </td>
                  <td className="fin">
                    {lisible(l.stockCentral)}
                    {l.stockCentral < l.quantiteDemandee && (
                      <span className="sous-texte alerte">{t('demandesPharmacies.validation.stockInsuffisant')}</span>
                    )}
                  </td>
                  <td>
                    <div className="accord">
                      <span className="demande-quantite">
                        <input
                          className="champ-quantite"
                          value={Number.isNaN(a.quantite) ? '' : String(a.quantite)}
                          onChange={(e) =>
                            modifier(l.id, { quantite: /^\d+$/.test(e.target.value) ? Number(e.target.value) : Number.NaN })
                          }
                          inputMode="numeric"
                          aria-label={`${t('demandesPharmacies.validation.quantiteAccordee')}, ${l.produitNom}`}
                          aria-invalid={err === 'quantite' || err === 'depasse' || undefined}
                        />
                        <span className="muet">{uniteAuPluriel(l.uniteBase, 2)}</span>
                      </span>
                      {err === 'quantite' && <span className="sous-texte erreur">{t('demandesPharmacies.validation.quantiteInvalide')}</span>}
                      {err === 'depasse' && (
                        <span className="sous-texte erreur">
                          {t('demandesPharmacies.validation.auPlus', { n: formatNombre(l.quantiteDemandee) })}
                        </span>
                      )}
                      {moins && (
                        <>
                          <select
                            value={a.motif}
                            onChange={(e) => modifier(l.id, { motif: e.target.value as Accord['motif'] })}
                            aria-label={`${t('demandesPharmacies.validation.motif')}, ${l.produitNom}`}
                            aria-invalid={err === 'motif' || undefined}
                          >
                            <option value="">{t('demandesPharmacies.validation.choisirMotif')}</option>
                            {MOTIFS.map((m) => (
                              <option key={m} value={m}>
                                {t(`demandes.motifsAccord.${m}`)}
                              </option>
                            ))}
                          </select>
                          {a.motif === 'AUTRE' && (
                            <input
                              value={a.motifTexte}
                              onChange={(e) => modifier(l.id, { motifTexte: e.target.value })}
                              maxLength={300}
                              placeholder={t('demandesPharmacies.validation.motifTextePlaceholder')}
                              aria-label={`${t('demandesPharmacies.validation.motifTexte')}, ${l.produitNom}`}
                              aria-invalid={err === 'motifTexte' || undefined}
                            />
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rienAccorde && <p className="sous-texte alerte">{t('erreurs.RIEN_ACCORDE')}</p>}
      {erreur !== null && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}
      <div className="demande-actions">
        <div className="demande-actions-fin">
          <Button variant="primary" onClick={valider} disabled={bloque}>
            {t('demandesPharmacies.validation.valider')}
          </Button>
        </div>
      </div>
    </section>
  )
}
