import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { texteOuNull, useDebounce } from '../../components/formulaire'
import ScanInput from '../../components/ScanInput'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { aujourdhuiIso, formatDate, formatNombre, joursAvant } from '../../format'
import { uniteAuPluriel } from '../achats/quantites'
import { CLES_MA_PHARMACIE, useMonStock, type LotEmplacementDto } from '../ma-pharmacie/api'
import { decoder } from '../receptions/api'
import { ETATS_RETOUR, type EtatRetour } from '../sorties/api'
import { CLES_RETOURS, creerRetour, MOTIFS_COURANTS } from './api'
import { ajouterLot, erreurLigne, lotDuCode, type LigneRetourSaisie, type MotifCourant } from './saisie'
import '../demandes/demandes.css'
import '../sorties/sorties.css'
import './retours.css'

type Message = { ok: string } | { erreur: string } | null

/** Seuil d'affichage « péremption proche » dans le choix des lots, en jours. */
const PROCHE = 90

/**
 * Retour de produits vers la pharmacie centrale par la pharmacie satellite : périmés, bientôt périmés,
 * rappelés, en surplus ou endommagés. Chaque lot porte son état et sa raison ; la centrale décide ensuite.
 */
export default function RetourEditeur() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const navigate = useNavigate()
  const stock = useMonStock()
  const aujourdhui = aujourdhuiIso()
  const lots = useMemo(() => (stock.data ?? []).filter((l) => l.quantite > 0), [stock.data])
  const parId = useMemo(() => new Map(lots.map((l) => [l.lotId, l])), [lots])

  const [lignes, setLignes] = useState<LigneRetourSaisie[]>([])
  const [note, setNote] = useState('')
  const [retour, setRetour] = useState<Message>(null)
  const [tente, setTente] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const libelleMotif = (m: MotifCourant) => t(`retours.motifs.${m}`)

  const ajouter = (lot: LotEmplacementDto) => {
    const maj = ajouterLot(lignes, lot, aujourdhui, libelleMotif)
    if (!maj) {
      setRetour({ erreur: t('retours.editeur.scan.EPUISE', { nom: lot.produitNom, lot: lot.numeroLot }) })
      return
    }
    setLignes(maj)
    setRetour({ ok: t('retours.editeur.ajoute', { nom: lot.produitNom, lot: lot.numeroLot }) })
  }

  const lire = async (valeur: string) => {
    try {
      const r = lotDuCode(lots, await decoder(valeur))
      if (r.ok) ajouter(r.lot)
      else setRetour({ erreur: t(`retours.editeur.scan.${r.erreur}`, { nom: r.nom ?? '', lot: 'numeroLot' in r ? (r.numeroLot ?? '') : '' }) })
    } catch (e) {
      setRetour({ erreur: message(e) })
    }
  }

  const modifier = (lotId: number, champs: Partial<LigneRetourSaisie>) =>
    setLignes((ls) => ls.map((l) => (l.lotId === lotId ? { ...l, ...champs } : l)))

  const erreurs = lignes.map((l) => erreurLigne(l, parId.get(l.lotId)?.quantite ?? 0))
  const valide = lignes.length > 0 && erreurs.every((e) => e === null)
  const unites = lignes.reduce((s, l) => s + (Number.isNaN(l.quantite) ? 0 : l.quantite), 0)

  const envoyer = async () => {
    setTente(true)
    setErreur(null)
    if (!valide) return
    setEnvoi(true)
    try {
      const cree = await creerRetour({
        note: texteOuNull(note),
        lignes: lignes.map((l) => ({ lotId: l.lotId, quantite: l.quantite, etat: l.etat, motif: l.motif.trim() })),
      })
      await Promise.all([
        client.invalidateQueries({ queryKey: CLES_MA_PHARMACIE.tout }),
        client.invalidateQueries({ queryKey: CLES_RETOURS.tout }),
      ])
      toast.succes(t('retours.editeur.envoye', { numero: cree.numero }))
      navigate(`/retours/${cree.id}`)
    } catch (e) {
      setErreur(message(e))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/retours">{t('retours.titre')}</Link>
          </p>
          <h1>{t('retours.editeur.titre')}</h1>
          <p>{t('retours.editeur.intro')}</p>
        </div>
      </div>

      <section className="panneau" aria-labelledby="retour-produits">
        <div className="demande-produits-entete">
          <h2 id="retour-produits">{t('retours.editeur.produits')}</h2>
          {lignes.length > 0 && <span className="muet">{t('retours.editeur.resume', { count: lignes.length, unites })}</span>}
        </div>
        <div className="sortie-ajout">
          <div>
            <ScanInput onScan={lire} disabled={!stock.data} />
            <p className="sous-texte">{t('retours.editeur.scanAide')}</p>
            {retour && (
              <p className={'ok' in retour ? 'scan-retour succes' : 'scan-retour erreur'} role={'ok' in retour ? 'status' : 'alert'}>
                {'ok' in retour ? retour.ok : retour.erreur}
              </p>
            )}
          </div>
          <ChoixLot lots={lots} aujourdhui={aujourdhui} onChoisir={ajouter} />
        </div>
        {stock.isError && <p className="message-erreur">{message(stock.error)}</p>}

        {lignes.length === 0 ? (
          <div className="table-vide">
            <EmptyState titre={t('retours.editeur.vide')} texte={t('retours.editeur.videTexte')} />
          </div>
        ) : (
          <div className="table-conteneur">
            <table className="table table-retour">
              <caption className="visually-hidden">{t('retours.editeur.produits')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('retours.produit')}</th>
                  <th scope="col">{t('retours.lot')}</th>
                  <th scope="col">{t('retours.quantite')}</th>
                  <th scope="col">{t('retours.etat')}</th>
                  <th scope="col">{t('retours.motif')}</th>
                  <th scope="col">
                    <span className="visually-hidden">{t('commun.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l, i) => {
                  const lot = parId.get(l.lotId)
                  if (!lot) return null
                  const err = tente || erreurs[i] === 'DEPASSE_STOCK' ? erreurs[i] : null
                  return (
                    <tr key={l.lotId}>
                      <td>
                        <div className="cellule-produit">
                          <strong>{lot.produitNom}</strong>
                          <span>
                            <span className="code">{lot.produitCode}</span>
                            {lot.formeDosage ? `, ${lot.formeDosage}` : ''}
                          </span>
                        </div>
                      </td>
                      <td>
                        <EtatLot lot={lot} aujourdhui={aujourdhui} />
                      </td>
                      <td>
                        <span className="demande-quantite">
                          <input
                            className="champ-quantite"
                            value={Number.isNaN(l.quantite) ? '' : String(l.quantite)}
                            onChange={(e) =>
                              modifier(l.lotId, { quantite: /^\d+$/.test(e.target.value) ? Number(e.target.value) : Number.NaN })
                            }
                            inputMode="numeric"
                            aria-label={`${t('retours.quantite')}, ${lot.produitNom} ${lot.numeroLot}`}
                            aria-invalid={err === 'QUANTITE' || err === 'DEPASSE_STOCK' || undefined}
                          />
                          <span className="muet">/ {formatNombre(lot.quantite)}</span>
                        </span>
                        {err === 'QUANTITE' && <span className="sous-texte erreur">{t('retours.editeur.quantiteRequise')}</span>}
                        {err === 'DEPASSE_STOCK' && <span className="sous-texte erreur">{t('retours.editeur.depasseStock')}</span>}
                        {!err && <span className="sous-texte">{uniteAuPluriel(lot.uniteBase, Number.isNaN(l.quantite) ? 2 : l.quantite)}</span>}
                      </td>
                      <td>
                        <select
                          value={l.etat}
                          onChange={(e) => modifier(l.lotId, { etat: e.target.value as EtatRetour })}
                          aria-label={`${t('retours.etat')}, ${lot.produitNom}`}
                        >
                          {ETATS_RETOUR.map((x) => (
                            <option key={x} value={x}>
                              {t(`sorties.retour.etats.${x}`)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          value={l.motif}
                          list="motifs-retour"
                          maxLength={300}
                          onChange={(e) => modifier(l.lotId, { motif: e.target.value })}
                          aria-label={`${t('retours.motif')}, ${lot.produitNom}`}
                          aria-invalid={err === 'MOTIF' || undefined}
                          placeholder={t('retours.editeur.motifPlaceholder')}
                        />
                        {err === 'MOTIF' && <span className="sous-texte erreur">{t('retours.editeur.motifRequis')}</span>}
                      </td>
                      <td>
                        <Button
                          variant="ghost"
                          taille="petite"
                          onClick={() => setLignes((ls) => ls.filter((x) => x.lotId !== l.lotId))}
                          aria-label={t('retours.editeur.retirer', { nom: lot.produitNom, lot: lot.numeroLot })}
                        >
                          {t('retours.editeur.retirerCourt')}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <datalist id="motifs-retour">
              {MOTIFS_COURANTS.map((m) => (
                <option key={m} value={libelleMotif(m)} />
              ))}
            </datalist>
          </div>
        )}
      </section>

      <section className="panneau">
        <Field label={t('retours.note')} hint={t('retours.editeur.noteAide')}>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} />
        </Field>
        <p className="sous-texte">{t('retours.editeur.suite')}</p>
        {erreur && (
          <p className="message-erreur" role="alert">
            {erreur}
          </p>
        )}
        {tente && lignes.length === 0 && (
          <p className="message-erreur" role="alert">
            {t('retours.editeur.videErreur')}
          </p>
        )}
        <div className="page-actions">
          <Link className="btn btn-ghost" to="/retours">
            {t('commun.annuler')}
          </Link>
          <Button variant="primary" onClick={envoyer} disabled={envoi}>
            {envoi ? t('retours.editeur.envoi') : t('retours.editeur.envoyer')}
          </Button>
        </div>
      </section>
    </>
  )
}

/** Numéro de lot, péremption et ce qui le rend inutilisable. */
export function EtatLot({ lot, aujourdhui }: { lot: { numeroLot: string; datePeremption: string; bloque: boolean }; aujourdhui: string }) {
  const { t } = useTranslation()
  const perime = lot.datePeremption < aujourdhui
  const proche = !perime && joursAvant(lot.datePeremption, new Date(`${aujourdhui}T12:00:00`)) <= PROCHE
  return (
    <div className="cellule-produit">
      <span className="code">{lot.numeroLot}</span>
      <span>
        {formatDate(lot.datePeremption)}{' '}
        {perime && <Badge ton="danger">{t('retours.perime')}</Badge>}
        {proche && <Badge ton="alerte">{t('retours.proche')}</Badge>}
        {lot.bloque && <Badge ton="danger">{t('retours.bloque')}</Badge>}
      </span>
    </div>
  )
}

/** Recherche dans le stock de la pharmacie, lot par lot (les périmés et bloqués aussi : ce sont eux qu'on rend). */
function ChoixLot({
  lots,
  aujourdhui,
  onChoisir,
}: {
  lots: LotEmplacementDto[]
  aujourdhui: string
  onChoisir: (l: LotEmplacementDto) => void
}) {
  const { t } = useTranslation()
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim().toLowerCase(), 150)
  const [aRendre, setARendre] = useState(false)
  const resultats = useMemo(() => {
    const ok = (l: LotEmplacementDto) =>
      l.produitNom.toLowerCase().includes(q) || l.produitCode.toLowerCase().includes(q) || l.numeroLot.toLowerCase().includes(q)
    if (aRendre) return lots.filter((l) => (l.datePeremption < aujourdhui || l.bloque) && (q.length === 0 || ok(l)))
    if (q.length < 2) return []
    return lots.filter(ok).slice(0, 15)
  }, [lots, q, aRendre, aujourdhui])
  const nbARendre = lots.filter((l) => l.datePeremption < aujourdhui || l.bloque).length

  return (
    <div className="choix-demande">
      <Field label={t('retours.editeur.chercher')}>
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setRecherche('')}
          placeholder={t('retours.editeur.recherchePlaceholder')}
          autoComplete="off"
        />
      </Field>
      <label className="case">
        <input type="checkbox" checked={aRendre} onChange={(e) => setARendre(e.target.checked)} />
        {t('retours.editeur.seulementARendre', { count: nbARendre })}
      </label>
      {(aRendre || (q.length >= 2 && recherche.trim() !== '')) && (
        <div className="choix-demande-resultats">
          {resultats.length === 0 ? (
            <p className="muet">{t('retours.editeur.aucunLot')}</p>
          ) : (
            <ul className="choix-demande-liste">
              {resultats.map((l) => (
                <li key={l.lotId}>
                  <div className="cellule-produit">
                    <strong>{l.produitNom}</strong>
                    <span>
                      <span className="code">{l.numeroLot}</span> · {formatDate(l.datePeremption)}
                      {l.datePeremption < aujourdhui && <> · {t('retours.perime')}</>}
                      {l.bloque && <> · {t('retours.bloque')}</>}
                    </span>
                  </div>
                  <span className="choix-demande-stock">{t('retours.editeur.enStock', { quantite: formatNombre(l.quantite) })}</span>
                  <Button
                    taille="petite"
                    onClick={() => {
                      setRecherche('')
                      onChoisir(l)
                    }}
                  >
                    {t('retours.editeur.ajouter')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
