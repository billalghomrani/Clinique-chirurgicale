import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Field from '../../components/Field'
import Modal from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatDateHeure } from '../../format'
import { CLES_MA_PHARMACIE } from '../ma-pharmacie/api'
import { CLES_SORTIES, ETATS_RETOUR, retournerSortie, useSortie, type EtatRetour, type SortieDto } from './api'
import '../demandes/demandes.css'
import './sorties.css'

/** Détail d'une sortie : demandeur, patient, lots remis et retours du service. */
export default function SortieDetailPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const { id } = useParams()
  const { aRole } = useAuth()
  const satellite = aRole('SATELLITE')
  const sortie = useSortie(Number(id))
  const [retour, setRetour] = useState(false)

  if (sortie.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (sortie.isError) return <p className="message-erreur">{message(sortie.error)}</p>
  const s = sortie.data
  const partielle = s.lignes.some((l) => l.quantiteRemise < l.quantiteDemandee)
  const restant = s.lignes.some((l) => l.lots.some((x) => x.quantite > x.quantiteRetournee))

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to={satellite ? '/sorties' : '/sorties-pharmacies'}>{satellite ? t('sorties.titre') : t('sorties.titreCentral')}</Link>
          </p>
          <h1 className="demande-titre">
            <span className="code">{s.numero}</span>
            <Badge ton="info">{t(`sorties.type.${s.demandeurType}`)}</Badge>
          </h1>
        </div>
        <div className="page-actions">
          <Button onClick={() => window.print()}>{t('sorties.detailPage.imprimer')}</Button>
          {satellite && restant && (
            <Button variant="primary" onClick={() => setRetour(true)}>
              {t('sorties.detailPage.enregistrerRetour')}
            </Button>
          )}
        </div>
      </div>

      <section className="panneau">
        <dl className="fiche">
          <div>
            <dt>{t('sorties.date')}</dt>
            <dd>{formatDateHeure(s.date)}</dd>
          </div>
          <div>
            <dt>{t('sorties.pharmacie')}</dt>
            <dd>{s.pharmacie}</dd>
          </div>
          <div>
            <dt>{t('sorties.remisA')}</dt>
            <dd>{s.demandeurNom}</dd>
          </div>
          {s.demandeurType !== 'PATIENT' && s.patientNom && (
            <div>
              <dt>{t('sorties.patient')}</dt>
              <dd>{s.patientNom}</dd>
            </div>
          )}
          {s.numeroDossier && (
            <div>
              <dt>{t('sorties.dossier')}</dt>
              <dd>{s.numeroDossier}</dd>
            </div>
          )}
          {s.service && (
            <div>
              <dt>{t('sorties.service')}</dt>
              <dd>{s.service}</dd>
            </div>
          )}
          {s.motif && (
            <div>
              <dt>{t('sorties.motif')}</dt>
              <dd>{s.motif}</dd>
            </div>
          )}
          <div>
            <dt>{t('sorties.creePar')}</dt>
            <dd>{s.creePar}</dd>
          </div>
          {s.note && (
            <div className="fiche-large">
              <dt>{t('sorties.note')}</dt>
              <dd>{s.note}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="panneau" aria-labelledby="sortie-lignes">
        <h2 id="sortie-lignes" className="panneau-titre">
          {t('sorties.detailPage.lignes')}
        </h2>
        {partielle && <p className="sortie-partielle">{t('sorties.detailPage.partielle')}</p>}
        <div className="table-conteneur">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('sorties.editeur.produit')}</th>
                <th scope="col">{t('sorties.detailPage.lot')}</th>
                <th scope="col">{t('sorties.detailPage.peremption')}</th>
                <th scope="col" className="fin">
                  {t('sorties.detailPage.demandee')}
                </th>
                <th scope="col" className="fin">
                  {t('sorties.detailPage.remise')}
                </th>
                <th scope="col" className="fin">
                  {t('sorties.detailPage.retournee')}
                </th>
              </tr>
            </thead>
            <tbody>
              {s.lignes.map((l) => {
                const rangs = l.lots.length === 0 ? [null] : l.lots
                return rangs.map((x, i) => (
                  <tr key={`${l.id}-${x?.id ?? 'aucun'}`}>
                    {i === 0 && (
                      <td rowSpan={rangs.length}>
                        <div className="cellule-produit">
                          <strong>{l.produitNom}</strong>
                          <span>
                            <span className="code">{l.produitCode}</span>
                            {l.formeDosage ? `, ${l.formeDosage}` : ''}
                          </span>
                        </div>
                      </td>
                    )}
                    <td>{x ? <span className="code">{x.numeroLot}</span> : '—'}</td>
                    <td>{x ? formatDate(x.datePeremption) : ''}</td>
                    {i === 0 && (
                      <td rowSpan={rangs.length} className="fin">
                        {l.quantiteDemandee}
                      </td>
                    )}
                    <td className="fin">{x ? x.quantite : 0}</td>
                    <td className="fin">{x && x.quantiteRetournee > 0 ? x.quantiteRetournee : ''}</td>
                  </tr>
                ))
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panneau" aria-labelledby="sortie-retours">
        <h2 id="sortie-retours" className="panneau-titre">
          {t('sorties.detailPage.retours')}
        </h2>
        {s.retours.length === 0 ? (
          <p className="muet">{t('sorties.detailPage.aucunRetour')}</p>
        ) : (
          <div className="table-conteneur">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('sorties.date')}</th>
                  <th scope="col">{t('sorties.editeur.produit')}</th>
                  <th scope="col">{t('sorties.detailPage.lot')}</th>
                  <th scope="col" className="fin">
                    {t('sorties.quantite')}
                  </th>
                  <th scope="col">{t('sorties.retour.etat')}</th>
                  <th scope="col">{t('sorties.retour.motif')}</th>
                  <th scope="col">{t('sorties.retour.renduPar')}</th>
                </tr>
              </thead>
              <tbody>
                {s.retours.map((r) => (
                  <tr key={r.id}>
                    <td>{formatDateHeure(r.date)}</td>
                    <td>{r.produitNom}</td>
                    <td>
                      <span className="code">{r.numeroLot}</span>
                    </td>
                    <td className="fin">{r.quantite}</td>
                    <td>
                      <Badge ton={r.etat === 'INTACT' ? 'succes' : 'alerte'}>{t(`sorties.retour.etats.${r.etat}`)}</Badge>
                    </td>
                    <td>{r.motif}</td>
                    <td>{r.renduPar}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {retour && <RetourModal sortie={s} onClose={() => setRetour(false)} />}
    </>
  )
}

type SaisieRetour = { quantite: string; etat: EtatRetour; motif: string }

function RetourModal({ sortie, onClose }: { sortie: SortieDto; onClose: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [renduPar, setRenduPar] = useState(sortie.demandeurType === 'PATIENT' ? '' : sortie.demandeurNom)
  const [saisie, setSaisie] = useState<Record<number, SaisieRetour>>({})
  const [tente, setTente] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<unknown>(null)
  const lots = sortie.lignes.flatMap((l) =>
    l.lots.filter((x) => x.quantite > x.quantiteRetournee).map((x) => ({ ...x, produitNom: l.produitNom, max: x.quantite - x.quantiteRetournee })),
  )
  const valeur = (id: number): SaisieRetour => saisie[id] ?? { quantite: '', etat: 'INTACT', motif: '' }
  const changer = (id: number, maj: Partial<SaisieRetour>) => setSaisie({ ...saisie, [id]: { ...valeur(id), ...maj } })
  const choisis = lots.filter((x) => valeur(x.id).quantite.trim() !== '')
  const quantiteOk = (x: (typeof lots)[number]) => {
    const q = valeur(x.id).quantite.trim()
    return q === '' || (/^\d+$/.test(q) && Number(q) >= 1 && Number(q) <= x.max)
  }
  const erreurs = {
    renduPar: renduPar.trim() === '',
    rien: choisis.length === 0,
    motif: choisis.some((x) => valeur(x.id).motif.trim() === ''),
    quantite: lots.some((x) => !quantiteOk(x)),
  }

  async function valider() {
    setTente(true)
    if (Object.values(erreurs).some(Boolean)) return
    setEnvoi(true)
    setErreur(null)
    try {
      const maj = await retournerSortie(sortie.id, {
        renduPar: renduPar.trim(),
        lignes: choisis.map((x) => ({
          lotSortieId: x.id,
          quantite: Number(valeur(x.id).quantite),
          etat: valeur(x.id).etat,
          motif: valeur(x.id).motif.trim(),
        })),
      })
      client.setQueryData(CLES_SORTIES.detail(sortie.id), maj)
      await Promise.all([
        client.invalidateQueries({ queryKey: CLES_SORTIES.tout }),
        client.invalidateQueries({ queryKey: CLES_MA_PHARMACIE.tout }),
      ])
      toast.succes(t('sorties.retour.enregistre'))
      onClose()
    } catch (e) {
      setErreur(e)
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      taille="large"
      titre={t('sorties.retour.titre', { numero: sortie.numero })}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button variant="primary" onClick={valider} disabled={envoi}>
            {t('sorties.retour.valider')}
          </Button>
        </>
      }
    >
      <p className="muet">{t('sorties.retour.intro')}</p>
      <Field label={t('sorties.retour.renduPar')} requis error={tente && erreurs.renduPar ? t('sorties.retour.renduParRequis') : null}>
        <input value={renduPar} onChange={(e) => setRenduPar(e.target.value)} maxLength={170} />
      </Field>
      <div className="table-conteneur">
        <table className="table retour-grille">
          <thead>
            <tr>
              <th scope="col">{t('sorties.editeur.produit')}</th>
              <th scope="col">{t('sorties.retour.quantite')}</th>
              <th scope="col">{t('sorties.retour.etat')}</th>
              <th scope="col">{t('sorties.retour.motif')}</th>
            </tr>
          </thead>
          <tbody>
            {lots.map((x) => {
              const v = valeur(x.id)
              return (
                <tr key={x.id}>
                  <td>
                    <div className="cellule-produit">
                      <strong>{x.produitNom}</strong>
                      <span>
                        <span className="code">{x.numeroLot}</span> · {formatDate(x.datePeremption)}
                      </span>
                    </div>
                  </td>
                  <td>
                    <input
                      className="champ-quantite"
                      inputMode="numeric"
                      value={v.quantite}
                      onChange={(e) => changer(x.id, { quantite: e.target.value })}
                      aria-label={`${t('sorties.retour.quantite')}, ${x.produitNom} ${x.numeroLot}`}
                      aria-invalid={!quantiteOk(x) || undefined}
                    />{' '}
                    <span className="muet">{t('sorties.retour.max', { max: x.max })}</span>
                  </td>
                  <td>
                    <select
                      value={v.etat}
                      onChange={(e) => changer(x.id, { etat: e.target.value as EtatRetour })}
                      aria-label={`${t('sorties.retour.etat')}, ${x.produitNom} ${x.numeroLot}`}
                    >
                      {ETATS_RETOUR.map((etat) => (
                        <option key={etat} value={etat}>
                          {t(`sorties.retour.etats.${etat}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      value={v.motif}
                      maxLength={300}
                      placeholder={t('sorties.retour.motifPlaceholder')}
                      onChange={(e) => changer(x.id, { motif: e.target.value })}
                      aria-label={`${t('sorties.retour.motif')}, ${x.produitNom} ${x.numeroLot}`}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {tente && erreurs.rien && <p className="message-erreur">{t('sorties.retour.rien')}</p>}
      {tente && !erreurs.rien && erreurs.motif && <p className="message-erreur">{t('sorties.retour.motifRequis')}</p>}
      {erreur !== null && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}
    </Modal>
  )
}
