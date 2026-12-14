import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import Modal from '../../components/Modal'
import Pagination from '../../components/Pagination'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatDateHeure, formatMontant, formatNombre } from '../../format'
import {
  bloquerLot,
  CLES_QUARANTAINE,
  debloquerLot,
  operer,
  useLotsBloques,
  useLotsQuarantaine,
  useOperations,
  type LotBloqueDto,
  type LotQuarantaineDto,
  type TypeOperation,
} from './api'
import '../sorties/sorties.css'
import './quarantaine.css'

type Onglet = 'quarantaine' | 'bloques' | 'historique'

/** Un lot visé par une opération, avec la quantité dont on dispose pour elle. */
export type LotCible = { lotId: number; produitNom: string; lotNumero: string; quantiteMax: number; uniteBase: string }

/**
 * Quarantaine et lots bloqués (cahier des charges §9, §12) : ce qui est isolé, ce qui est bloqué et pourquoi,
 * et l'historique des isolements, libérations et destructions.
 */
export default function QuarantainePage() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const decideur = aRole('ADMIN', 'PHARMACIEN')
  const [onglet, setOnglet] = useState<Onglet>('quarantaine')
  const lots = useLotsQuarantaine()
  const bloques = useLotsBloques()

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('quarantaine.titre')}</h1>
          <p>{t('quarantaine.intro')}</p>
        </div>
      </div>

      <div className="cartes-resume">
        <Carte titre={t('quarantaine.cartes.lots')} valeur={lots.data ? formatNombre(lots.data.length) : '…'} />
        <Carte
          titre={t('quarantaine.cartes.valeur')}
          valeur={lots.data ? formatMontant(lots.data.reduce((s, l) => s + l.valeur, 0)) : '…'}
        />
        <Carte
          titre={t('quarantaine.cartes.perimes')}
          valeur={lots.data ? formatNombre(lots.data.filter((l) => l.perime).length) : '…'}
          ton={lots.data?.some((l) => l.perime) ? 'danger' : undefined}
        />
        <Carte
          titre={t('quarantaine.cartes.bloques')}
          valeur={bloques.data ? formatNombre(bloques.data.length) : '…'}
          ton={bloques.data?.some((b) => b.quantiteSatellites > 0) ? 'alerte' : undefined}
        />
      </div>

      <div className="onglets" role="tablist">
        {(['quarantaine', 'bloques', 'historique'] as const).map((o) => (
          <button key={o} type="button" role="tab" className="onglet" aria-selected={onglet === o} onClick={() => setOnglet(o)}>
            {t(`quarantaine.onglets.${o}`)}
          </button>
        ))}
      </div>

      {onglet === 'quarantaine' && <EnQuarantaine decideur={decideur} />}
      {onglet === 'bloques' && <LotsBloques decideur={decideur} />}
      {onglet === 'historique' && <Historique />}
    </>
  )
}

function Carte({ titre, valeur, ton }: { titre: string; valeur: string; ton?: 'danger' | 'alerte' }) {
  return (
    <div className={ton ? `carte-resume ${ton}` : 'carte-resume'}>
      <span className="carte-resume-titre">{titre}</span>
      <strong className="carte-resume-valeur">{valeur}</strong>
    </div>
  )
}

function EnQuarantaine({ decideur }: { decideur: boolean }) {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const lots = useLotsQuarantaine()
  const [action, setAction] = useState<{ type: TypeOperation; lot: LotCible } | null>(null)

  if (lots.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (lots.isError) return <p className="message-erreur">{message(lots.error)}</p>
  if (lots.data.length === 0)
    return (
      <div className="table-vide">
        <EmptyState titre={t('quarantaine.vide')} texte={t('quarantaine.videTexte')} />
      </div>
    )
  const cible = (l: LotQuarantaineDto): LotCible => ({
    lotId: l.lotId,
    produitNom: l.produitNom,
    lotNumero: l.lotNumero,
    quantiteMax: l.quantite,
    uniteBase: l.uniteBase,
  })

  return (
    <>
      <div className="table-conteneur">
        <table className="table">
          <caption className="visually-hidden">{t('quarantaine.onglets.quarantaine')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('quarantaine.produit')}</th>
              <th scope="col">{t('quarantaine.lot')}</th>
              <th scope="col" className="fin">
                {t('quarantaine.quantite')}
              </th>
              <th scope="col" className="fin">
                {t('quarantaine.valeur')}
              </th>
              <th scope="col">{t('quarantaine.motif')}</th>
              {decideur && (
                <th scope="col">
                  <span className="visually-hidden">{t('commun.actions')}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {lots.data.map((l) => (
              <tr key={l.lotId}>
                <td>
                  <div className="cellule-produit">
                    <Link to={`/stock/produits/${l.produitId}`}>
                      <strong>{l.produitNom}</strong>
                    </Link>
                    <span>
                      <span className="code">{l.produitCode}</span>
                      {l.formeDosage ? `, ${l.formeDosage}` : ''}
                    </span>
                  </div>
                </td>
                <td>
                  <div className="cellule-produit">
                    <span className="code">{l.lotNumero}</span>
                    <span>
                      {formatDate(l.datePeremption)} {l.perime && <Badge ton="danger">{t('quarantaine.perime')}</Badge>}
                      {l.bloque && <Badge ton="danger">{t('quarantaine.bloque')}</Badge>}
                    </span>
                  </div>
                </td>
                <td className="fin code">{formatNombre(l.quantite)}</td>
                <td className="fin">{formatMontant(l.valeur)}</td>
                <td>
                  <div className="cellule-produit">
                    <span>{l.motif ?? '—'}</span>
                    {l.depuis && <span>{t('quarantaine.depuis', { date: formatDateHeure(l.depuis) })}</span>}
                  </div>
                </td>
                {decideur && (
                  <td className="nowrap">
                    <div className="actions-ligne">
                      <Button
                        taille="petite"
                        disabled={l.perime || l.bloque}
                        title={l.perime ? t('quarantaine.pasLiberable.perime') : l.bloque ? t('quarantaine.pasLiberable.bloque') : undefined}
                        onClick={() => setAction({ type: 'LIBERATION', lot: cible(l) })}
                      >
                        {t('quarantaine.liberer')}
                      </Button>
                      <Button taille="petite" variant="danger" onClick={() => setAction({ type: 'DESTRUCTION', lot: cible(l) })}>
                        {t('quarantaine.detruire')}
                      </Button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {action && <OperationModal type={action.type} lot={action.lot} onClose={() => setAction(null)} />}
    </>
  )
}

/** Isoler, libérer ou détruire une quantité d'un lot ; la raison est toujours demandée. */
export function OperationModal({ type, lot, onClose }: { type: TypeOperation; lot: LotCible; onClose: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [quantite, setQuantite] = useState(String(lot.quantiteMax))
  const [motif, setMotif] = useState('')
  const [tente, setTente] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const n = /^\d+$/.test(quantite) ? Number(quantite) : Number.NaN
  const erreurQuantite = Number.isNaN(n) || n < 1 ? 'quantiteRequise' : n > lot.quantiteMax ? 'quantiteMax' : null
  const erreurMotif = motif.trim() ? null : 'motifRequis'

  const valider = async () => {
    setTente(true)
    if (erreurQuantite || erreurMotif) return
    setEnvoi(true)
    setErreur(null)
    try {
      await operer(type, { lotId: lot.lotId, quantite: n, motif: motif.trim() })
      await Promise.all([client.invalidateQueries({ queryKey: CLES_QUARANTAINE.tout }), client.invalidateQueries({ queryKey: ['stock'] })])
      toast.succes(t(`quarantaine.operation.${type}.fait`, { quantite: n, nom: lot.produitNom, lot: lot.lotNumero }))
      onClose()
    } catch (e) {
      setErreur(message(e))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      titre={t(`quarantaine.operation.${type}.titre`)}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button variant={type === 'DESTRUCTION' ? 'danger' : 'primary'} onClick={valider} disabled={envoi}>
            {t(`quarantaine.operation.${type}.bouton`)}
          </Button>
        </>
      }
    >
      <p>
        <strong>{lot.produitNom}</strong> · <span className="code">{lot.lotNumero}</span>
      </p>
      <p className="sous-texte">{t(`quarantaine.operation.${type}.aide`)}</p>
      <div className="formulaire">
        <Field
          label={t('quarantaine.quantite')}
          requis
          hint={t('quarantaine.operation.max', { quantite: formatNombre(lot.quantiteMax), unite: lot.uniteBase })}
          error={tente && erreurQuantite ? t(`quarantaine.operation.${erreurQuantite}`) : null}
        >
          <input value={quantite} onChange={(e) => setQuantite(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label={t('quarantaine.motif')} requis error={tente && erreurMotif ? t('quarantaine.operation.motifRequis') : null}>
          <input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={300} />
        </Field>
      </div>
      {erreur && (
        <p className="message-erreur" role="alert">
          {erreur}
        </p>
      )}
    </Modal>
  )
}

/** Bloquer un lot (rappel du fabricant, doute qualité), en isolant au besoin son stock de la centrale. */
export function BlocageModal({ lot, onClose }: { lot: Omit<LotCible, 'uniteBase'>; onClose: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [motif, setMotif] = useState('')
  const [isoler, setIsoler] = useState(lot.quantiteMax > 0)
  const [tente, setTente] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const valider = async () => {
    setTente(true)
    if (!motif.trim()) return
    setEnvoi(true)
    setErreur(null)
    try {
      await bloquerLot(lot.lotId, motif.trim(), isoler)
      await Promise.all([client.invalidateQueries({ queryKey: CLES_QUARANTAINE.tout }), client.invalidateQueries({ queryKey: ['stock'] })])
      toast.succes(t('quarantaine.blocage.fait', { nom: lot.produitNom, lot: lot.lotNumero }))
      onClose()
    } catch (e) {
      setErreur(message(e))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      titre={t('quarantaine.blocage.titre')}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button variant="danger" onClick={valider} disabled={envoi}>
            {t('quarantaine.blocage.bouton')}
          </Button>
        </>
      }
    >
      <p>
        <strong>{lot.produitNom}</strong> · <span className="code">{lot.lotNumero}</span>
      </p>
      <p className="sous-texte">{t('quarantaine.blocage.aide')}</p>
      <div className="formulaire">
        <Field label={t('quarantaine.motif')} requis error={tente && !motif.trim() ? t('quarantaine.operation.motifRequis') : null}>
          <input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={255} placeholder={t('quarantaine.blocage.placeholder')} />
        </Field>
        {lot.quantiteMax > 0 && (
          <label className="case">
            <input type="checkbox" checked={isoler} onChange={(e) => setIsoler(e.target.checked)} />
            {t('quarantaine.blocage.isoler', { quantite: formatNombre(lot.quantiteMax) })}
          </label>
        )}
      </div>
      {erreur && (
        <p className="message-erreur" role="alert">
          {erreur}
        </p>
      )}
    </Modal>
  )
}

function LotsBloques({ decideur }: { decideur: boolean }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const bloques = useLotsBloques()
  const [aDebloquer, setADebloquer] = useState<LotBloqueDto | null>(null)
  const [envoi, setEnvoi] = useState(false)

  const debloquer = async () => {
    if (!aDebloquer) return
    setEnvoi(true)
    try {
      await debloquerLot(aDebloquer.lotId)
      await Promise.all([client.invalidateQueries({ queryKey: CLES_QUARANTAINE.tout }), client.invalidateQueries({ queryKey: ['stock'] })])
      toast.succes(t('quarantaine.deblocage.fait', { nom: aDebloquer.produitNom, lot: aDebloquer.lotNumero }))
      setADebloquer(null)
    } catch (e) {
      toast.erreur(message(e))
    } finally {
      setEnvoi(false)
    }
  }

  if (bloques.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (bloques.isError) return <p className="message-erreur">{message(bloques.error)}</p>
  if (bloques.data.length === 0)
    return (
      <div className="table-vide">
        <EmptyState titre={t('quarantaine.bloques.vide')} texte={t('quarantaine.bloques.videTexte')} />
      </div>
    )

  return (
    <>
      <div className="table-conteneur">
        <table className="table">
          <caption className="visually-hidden">{t('quarantaine.onglets.bloques')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('quarantaine.produit')}</th>
              <th scope="col">{t('quarantaine.lot')}</th>
              <th scope="col">{t('quarantaine.motif')}</th>
              <th scope="col">{t('quarantaine.bloques.ou')}</th>
              {decideur && (
                <th scope="col">
                  <span className="visually-hidden">{t('commun.actions')}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {bloques.data.map((b) => (
              <tr key={b.lotId}>
                <td>
                  <div className="cellule-produit">
                    <Link to={`/stock/produits/${b.produitId}`}>
                      <strong>{b.produitNom}</strong>
                    </Link>
                    <span className="code">{b.produitCode}</span>
                  </div>
                </td>
                <td>
                  <div className="cellule-produit">
                    <span className="code">{b.lotNumero}</span>
                    <span>
                      {formatDate(b.datePeremption)} {b.perime && <Badge ton="danger">{t('quarantaine.perime')}</Badge>}
                    </span>
                  </div>
                </td>
                <td>
                  <div className="cellule-produit">
                    <span>{b.motif}</span>
                    {b.bloqueLe && <span>{t('quarantaine.bloques.par', { nom: b.bloquePar ?? '', date: formatDateHeure(b.bloqueLe) })}</span>}
                  </div>
                </td>
                <td>
                  <ul className="repartition-lot">
                    {(
                      [
                        ['centrale', b.quantiteCentrale],
                        ['satellites', b.quantiteSatellites],
                        ['transit', b.quantiteTransit],
                        ['quarantaine', b.quantiteQuarantaine],
                      ] as const
                    )
                      .filter(([, q]) => q > 0)
                      .map(([ou, q]) => (
                        <li key={ou} className={ou === 'satellites' ? 'alerte' : undefined}>
                          {t(`quarantaine.bloques.lieux.${ou}`)} : <strong>{formatNombre(q)}</strong>
                        </li>
                      ))}
                    {b.quantiteCentrale + b.quantiteSatellites + b.quantiteTransit + b.quantiteQuarantaine === 0 && (
                      <li className="muet">{t('quarantaine.bloques.plusEnStock')}</li>
                    )}
                  </ul>
                </td>
                {decideur && (
                  <td>
                    <Button taille="petite" onClick={() => setADebloquer(b)}>
                      {t('quarantaine.debloquer')}
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sous-texte">{t('quarantaine.bloques.aide')}</p>
      <ConfirmDialog
        open={aDebloquer !== null}
        titre={t('quarantaine.deblocage.titre')}
        message={aDebloquer ? t('quarantaine.deblocage.message', { nom: aDebloquer.produitNom, lot: aDebloquer.lotNumero }) : ''}
        libelleConfirmer={t('quarantaine.debloquer')}
        enCours={envoi}
        onConfirmer={debloquer}
        onAnnuler={() => setADebloquer(null)}
      />
    </>
  )
}

function Historique() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const [type, setType] = useState<TypeOperation | ''>('')
  const [page, setPage] = useState(0)
  const operations = useOperations(undefined, type || undefined, page)

  return (
    <>
      <div className="barre-filtres">
        <Field label={t('quarantaine.historique.type')}>
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as TypeOperation | '')
              setPage(0)
            }}
          >
            <option value="">{t('quarantaine.historique.tous')}</option>
            {(['ISOLEMENT', 'LIBERATION', 'DESTRUCTION'] as const).map((x) => (
              <option key={x} value={x}>
                {t(`quarantaine.types.${x}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {operations.isPending && <p role="status">{t('commun.chargement')}</p>}
      {operations.isError && <p className="message-erreur">{message(operations.error)}</p>}
      {operations.data &&
        (operations.data.content.length === 0 ? (
          <div className="table-vide">
            <EmptyState titre={t('quarantaine.historique.vide')} />
          </div>
        ) : (
          <>
            <div className="table-conteneur">
              <table className="table">
                <caption className="visually-hidden">{t('quarantaine.onglets.historique')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('quarantaine.historique.date')}</th>
                    <th scope="col">{t('quarantaine.historique.type')}</th>
                    <th scope="col">{t('quarantaine.produit')}</th>
                    <th scope="col" className="fin">
                      {t('quarantaine.quantite')}
                    </th>
                    <th scope="col">{t('quarantaine.motif')}</th>
                    <th scope="col">{t('quarantaine.historique.par')}</th>
                  </tr>
                </thead>
                <tbody>
                  {operations.data.content.map((o) => (
                    <tr key={o.id}>
                      <td className="nowrap">{formatDateHeure(o.date)}</td>
                      <td>
                        <Badge ton={o.type === 'DESTRUCTION' ? 'danger' : o.type === 'LIBERATION' ? 'succes' : 'alerte'}>
                          {t(`quarantaine.types.${o.type}`)}
                        </Badge>
                      </td>
                      <td>
                        <div className="cellule-produit">
                          <strong>{o.produitNom}</strong>
                          <span className="code">{o.lotNumero}</span>
                        </div>
                      </td>
                      <td className="fin code">{formatNombre(o.quantite)}</td>
                      <td>
                        <div className="cellule-produit">
                          <span>{o.motif}</span>
                          {o.retourId !== null && (
                            <span>
                              <Link to={`/retours-pharmacies/${o.retourId}`}>{t('quarantaine.historique.retour', { numero: o.retourNumero })}</Link>
                            </span>
                          )}
                        </div>
                      </td>
                      <td>{o.utilisateur}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={operations.data.total} size={20} onPage={setPage} />
          </>
        ))}
    </>
  )
}
