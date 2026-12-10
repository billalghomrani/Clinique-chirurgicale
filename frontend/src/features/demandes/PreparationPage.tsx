import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Icone from '../../components/Icone'
import Modal from '../../components/Modal'
import ScanInput from '../../components/ScanInput'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate } from '../../format'
import { quantiteLisible, uniteAuPluriel } from '../achats/quantites'
import { afficherCode } from '../receptions/codeAffiche'
import { decoder } from '../receptions/api'
import '../receptions/receptions.css'
import { DatePeremption } from '../stock/affichage'
import '../stock/stock.css'
import {
  CLES_DEMANDES,
  expedierDemande,
  ouvrirBonTransfert,
  useDemande,
  useLotsCentraux,
  type DemandeDto,
  type LigneDemandeDto,
} from './api'
import { effacerBrouillon, enregistrerBrouillon, lireBrouillon } from './brouillon'
import {
  ajouterScan,
  plafondLot,
  prepare,
  resteDuLot,
  type LignePreparable,
  type LotCentral,
  type LotPrepare,
  type Preparation,
} from './preparation'
import StatutDemande from './StatutDemande'
import './demandes.css'

/** Erreurs du serveur dont le détail nomme le lot ou le produit en cause : plus utile que le message générique. */
const ERREURS_PRECISES = ['STOCK_INSUFFISANT', 'LOT_PERIME', 'PREPARATION_DEPASSE_ACCORDE']

const cleBrouillon = (utilisateurId: number, demandeId: number) => `pharma.preparation.v1.${utilisateurId}.${demandeId}`

/** Préparation d'une demande validée : chaque boîte scannée est mise de côté, puis l'envoi est confirmé. */
export default function PreparationPage() {
  const { t } = useTranslation()
  const { me } = useAuth()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const demande = useDemande(id)
  const [expediee, setExpediee] = useState<DemandeDto | null>(null)
  const cle = cleBrouillon(me?.id ?? 0, id)
  const obsolete = expediee === null && demande.data !== undefined && demande.data.statut !== 'VALIDEE'

  useEffect(() => {
    if (obsolete) effacerBrouillon(cle)
  }, [obsolete, cle])

  if (expediee) return <EnvoiConfirme demande={expediee} />
  if (demande.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (demande.isError) {
    const introuvable = demande.error instanceof ApiError && demande.error.status === 404
    return (
      <div className="formulaire">
        <p className="message-erreur">{introuvable ? t('erreurs.DEMANDE_INTROUVABLE') : message(demande.error)}</p>
        <Link to="/demandes-pharmacies">{t('demandesPharmacies.retourListe')}</Link>
      </div>
    )
  }
  if (obsolete) {
    return (
      <div className="formulaire">
        <p className="message-info">{t('preparation.plusAPreparer')}</p>
        <Link to={`/demandes-pharmacies/${id}`}>{t('preparation.voirDemande', { numero: demande.data.numero })}</Link>
      </div>
    )
  }
  return <Preparer demande={demande.data} cle={cle} onExpediee={setExpediee} />
}

/** Lignes à servir : celles où quelque chose a été accordé. */
const lignesAServir = (d: DemandeDto) => d.lignes.filter((l) => (l.quantiteAccordee ?? 0) > 0)

const preparable = (l: LigneDemandeDto): LignePreparable => ({
  id: l.id,
  produitId: l.produitId,
  accordee: l.quantiteAccordee ?? 0,
  unitesParBoite: l.unitesParBoite,
})

/** Préparation gardée sur ce poste, limitée aux lignes encore à servir. */
function preparationReprise(cle: string, d: DemandeDto): Preparation {
  const gardee = lireBrouillon<Preparation>(cle)
  if (!gardee || typeof gardee !== 'object') return {}
  const reprise: Preparation = {}
  for (const l of lignesAServir(d)) {
    const lots = gardee[l.id]
    if (Array.isArray(lots)) reprise[l.id] = lots.filter((lot) => Number.isInteger(lot?.quantite) && lot.quantite > 0)
  }
  return reprise
}

const totalPrepare = (p: Preparation) => Object.keys(p).reduce((s, id) => s + prepare(p, Number(id)), 0)

type RetourScan = { ajoute?: string; alerte?: string; erreur?: string }

function Preparer({ demande: d, cle, onExpediee }: { demande: DemandeDto; cle: string; onExpediee: (d: DemandeDto) => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const message = useErrorMessage()
  const lotsCentraux = useLotsCentraux(d.id)
  const [preparation, setPreparation] = useState<Preparation>(() => preparationReprise(cle, d))
  const courante = useRef(preparation)
  const file = useRef(Promise.resolve())
  const [retour, setRetour] = useState<RetourScan | null>(null)
  const [incomplet, setIncomplet] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const lignes = lignesAServir(d)

  function appliquer(p: Preparation) {
    courante.current = p
    setPreparation(p)
    enregistrerBrouillon(cle, p, totalPrepare(p) === 0)
  }

  const lisible = (l: LigneDemandeDto, n: number) => quantiteLisible(t, n, l.unitesParBoite, l.uniteBase)

  function scanner(valeur: string) {
    const lots = lotsCentraux.data ?? []
    file.current = file.current.then(async () => {
      setRetour(null)
      let dec
      try {
        dec = await decoder(valeur)
      } catch (e) {
        setRetour({ erreur: `${t('reception.avertissements.decodage', { valeur: afficherCode(valeur) })} ${message(e)}` })
        return
      }
      if (dec.type === 'INVALIDE') return setRetour({ erreur: t('reception.avertissements.CODE_INVALIDE', { valeur: afficherCode(valeur) }) })
      if (!dec.produit) {
        const cleTexte = dec.type === 'HIBC_SECONDAIRE' ? 'preparation.scan.secondaire' : 'preparation.scan.inconnu'
        return setRetour({ erreur: t(cleTexte, { valeur: afficherCode(valeur) }) })
      }
      const produit = dec.produit.nom
      const ligne = d.lignes.find((l) => l.produitId === dec.produit?.id && (l.quantiteAccordee ?? 0) > 0)
      if (!ligne) return setRetour({ erreur: t('preparation.erreurs.HORS_DEMANDE', { produit }) })
      // Un lot lu sur la boîte mais inconnu ici : ne jamais le remplacer par un autre lot.
      if (dec.numeroLot && dec.lotId === null) return setRetour({ erreur: t('preparation.erreurs.LOT_INDISPONIBLE', { produit }) })
      const r = ajouterScan(courante.current, lignes.map(preparable), dec.produit.id, dec.lotId, lots)
      if (!r.ok) return setRetour({ erreur: t(`preparation.erreurs.${r.erreur}`, { produit }) })
      appliquer(r.preparation)
      setRetour({
        ajoute: t('preparation.ajoute', { quantite: lisible(ligne, r.ajoute), produit, lot: r.lot.numeroLot }),
        alerte: r.horsFefo ? t('preparation.horsFefo') : undefined,
      })
    })
  }

  function modifierLots(ligneId: number, lots: LotPrepare[]) {
    appliquer({ ...courante.current, [ligneId]: lots })
  }

  async function expedier() {
    setIncomplet(false)
    setEnvoi(true)
    setErreur(null)
    const p = courante.current
    const req = {
      lignes: lignes.flatMap((l) =>
        (p[l.id] ?? []).filter((lot) => lot.quantite > 0).map((lot) => ({ ligneDemandeId: l.id, lotId: lot.lotId, quantite: lot.quantite })),
      ),
    }
    try {
      const resultat = await expedierDemande(d.id, req)
      effacerBrouillon(cle)
      onExpediee(resultat)
      client.setQueryData(CLES_DEMANDES.detail(d.id), resultat)
      await Promise.all([client.invalidateQueries({ queryKey: CLES_DEMANDES.tout }), client.invalidateQueries({ queryKey: ['stock'] })])
    } catch (err) {
      setEnvoi(false)
      const precis = err instanceof ApiError && ERREURS_PRECISES.includes(err.code) && err.detail
      setErreur(precis || message(err))
      if (err instanceof ApiError && ERREURS_PRECISES.includes(err.code)) {
        await client.invalidateQueries({ queryKey: ['demandes', d.id, 'lots-centraux'] })
      }
      if (err instanceof ApiError && err.code === 'DEMANDE_STATUT_INVALIDE') {
        await client.invalidateQueries({ queryKey: CLES_DEMANDES.detail(d.id) })
      }
    }
  }

  const manquants = lignes.filter((l) => prepare(preparation, l.id) < (l.quantiteAccordee ?? 0))
  const rien = totalPrepare(preparation) === 0

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/demandes-pharmacies">{t('demandesPharmacies.titre')}</Link>
            {' / '}
            <Link to={`/demandes-pharmacies/${d.id}`}>{d.numero}</Link>
          </p>
          <h1 className="demande-titre">
            {t('preparation.titre', { numero: d.numero })}
            {d.urgent && <Badge ton="danger">{t('demandes.urgent')}</Badge>}
          </h1>
          <p className="page-intro">{t('preparation.pour', { pharmacie: d.emplacementNom })}</p>
        </div>
        <div className="page-actions">
          <Button variant="primary" onClick={() => (manquants.length > 0 ? setIncomplet(true) : expedier())} disabled={rien || envoi}>
            <Icone nom="transfert" />
            {t('preparation.confirmer')}
          </Button>
        </div>
      </div>

      <p className="demande-intro">{t('preparation.intro')}</p>

      {lotsCentraux.isPending ? (
        <p role="status">{t('commun.chargement')}</p>
      ) : lotsCentraux.isError ? (
        <p className="message-erreur" role="alert">
          {message(lotsCentraux.error)}
        </p>
      ) : (
        <>
          <div className="zone-scan">
            <ScanInput onScan={scanner} garderFocus disabled={envoi} placeholder={t('preparation.scanPlaceholder')} />
          </div>
          <div aria-live="polite">
            {retour?.ajoute && <p className="message-succes-scan">{retour.ajoute}</p>}
            {retour?.alerte && <p className="message-alerte-scan">{retour.alerte}</p>}
          </div>
          {retour?.erreur && (
            <p className="message-erreur" role="alert">
              {retour.erreur}
            </p>
          )}
          {erreur && (
            <p className="message-erreur" role="alert">
              {erreur}
            </p>
          )}

          <div className="table-conteneur">
            <table className="table table-preparation">
              <caption className="visually-hidden">{t('preparation.titre', { numero: d.numero })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('demandes.produit')}</th>
                  <th scope="col" className="fin">
                    {t('preparation.accorde')}
                  </th>
                  <th scope="col" className="fin">
                    {t('preparation.prepare')}
                  </th>
                  <th scope="col">{t('preparation.etat')}</th>
                </tr>
              </thead>
              {lignes.map((l) => (
                <LignePreparation
                  key={l.id}
                  ligne={l}
                  preparation={preparation}
                  lots={(lotsCentraux.data ?? []).filter((lot) => lot.produitId === l.produitId)}
                  onChange={(lots) => modifierLots(l.id, lots)}
                />
              ))}
            </table>
          </div>
        </>
      )}

      <Modal
        open={incomplet}
        titre={t('preparation.incompletTitre')}
        onClose={() => setIncomplet(false)}
        pied={
          <>
            <Button onClick={() => setIncomplet(false)}>{t('commun.annuler')}</Button>
            <Button variant="primary" onClick={expedier} disabled={envoi}>
              {t('preparation.envoyerQuandMeme')}
            </Button>
          </>
        }
      >
        <p>{t('preparation.incompletIntro')}</p>
        <ul className="preparation-manquants">
          {manquants.map((l) => (
            <li key={l.id}>
              {t('preparation.ligneIncomplete', {
                produit: l.produitNom,
                accorde: lisible(l, l.quantiteAccordee ?? 0),
                prepare: lisible(l, prepare(preparation, l.id)),
              })}
            </li>
          ))}
        </ul>
        <p>
          <strong>{t('preparation.reste')}</strong>
        </p>
      </Modal>
    </>
  )
}

/** Une ligne de la demande et les lots mis de côté pour elle. */
function LignePreparation({
  ligne: l,
  preparation,
  lots,
  onChange,
}: {
  ligne: LigneDemandeDto
  preparation: Preparation
  lots: LotCentral[]
  onChange: (lots: LotPrepare[]) => void
}) {
  const { t } = useTranslation()
  const accordee = l.quantiteAccordee ?? 0
  const fait = prepare(preparation, l.id)
  const prepares = preparation[l.id] ?? []
  const lisible = (n: number) => quantiteLisible(t, n, l.unitesParBoite, l.uniteBase)
  const ligne = preparable(l)
  const etat = fait === 0 ? 'aPreparer' : fait >= accordee ? 'complet' : 'partiel'
  const ton = etat === 'complet' ? 'succes' : etat === 'partiel' ? 'alerte' : 'neutre'

  /** Passe une quantité sur un autre lot du produit ; s'il est déjà préparé, les deux s'additionnent. */
  function changerLot(ancien: number, nouveau: number) {
    const deplace = prepares.find((p) => p.lotId === ancien)
    const cible = lots.find((lot) => lot.lotId === nouveau)
    if (!deplace || !cible) return
    const sans = prepares.filter((p) => p.lotId !== ancien)
    const sansPreparation = { ...preparation, [l.id]: sans }
    const deja = sans.find((p) => p.lotId === nouveau)?.quantite ?? 0
    const quantite = Math.min(deja + deplace.quantite, plafondLot(sansPreparation, ligne, cible, nouveau))
    const fusion = { lotId: cible.lotId, numeroLot: cible.numeroLot, datePeremption: cible.datePeremption, quantite }
    onChange(deja > 0 ? sans.map((p) => (p.lotId === nouveau ? fusion : p)) : prepares.map((p) => (p.lotId === ancien ? fusion : p)))
  }

  return (
    <tbody className="preparation-ligne">
      <tr>
        <td>
          <strong>{l.produitNom}</strong>
          <span className="sous-texte">
            <span className="code">{l.produitCode}</span>
            {l.formeDosage && ` ${l.formeDosage}`}
          </span>
        </td>
        <td className="fin">{lisible(accordee)}</td>
        <td className="fin">{lisible(fait)}</td>
        <td>
          <Badge ton={ton}>{t(`preparation.etats.${etat}`)}</Badge>
        </td>
      </tr>
      {prepares.map((p) => {
        const plafond = plafondLot(preparation, ligne, lots.find((lot) => lot.lotId === p.lotId), p.lotId)
        return (
          <tr key={p.lotId} className="preparation-lot">
            <td colSpan={4}>
              <div className="preparation-lot-champs">
                <select
                  className="champ"
                  aria-label={t('preparation.lotDe', { produit: l.produitNom })}
                  value={p.lotId}
                  onChange={(e) => changerLot(p.lotId, Number(e.target.value))}
                >
                  {!lots.some((lot) => lot.lotId === p.lotId) && <option value={p.lotId}>{p.numeroLot}</option>}
                  {lots.map((lot) => {
                    const reste = resteDuLot(lot, preparation) + (lot.lotId === p.lotId ? p.quantite : 0)
                    return (
                      <option key={lot.lotId} value={lot.lotId} disabled={reste <= 0 && lot.lotId !== p.lotId}>
                        {t('preparation.optionLot', { lot: lot.numeroLot, date: formatDate(lot.datePeremption), reste: lisible(Math.max(reste, 0)) })}
                      </option>
                    )
                  })}
                </select>
                <span className="preparation-peremption">
                  <span className="muet">{t('preparation.peremption')}</span> <DatePeremption iso={p.datePeremption} />
                </span>
                <QuantiteLot
                  valeur={p.quantite}
                  max={plafond}
                  unite={l.uniteBase}
                  libelle={t('preparation.quantiteLot', { lot: p.numeroLot, produit: l.produitNom })}
                  onChange={(n) => onChange(prepares.map((x) => (x.lotId === p.lotId ? { ...x, quantite: n } : x)))}
                />
                <Button
                  variant="ghost"
                  aria-label={t('preparation.retirerLot', { lot: p.numeroLot, produit: l.produitNom })}
                  onClick={() => onChange(prepares.filter((x) => x.lotId !== p.lotId))}
                >
                  {t('demandes.editeur.retirer')}
                </Button>
              </div>
            </td>
          </tr>
        )
      })}
    </tbody>
  )
}

/** Quantité d'un lot, en unités de base ; une saisie hors limites revient à la dernière valeur juste en quittant le champ. */
function QuantiteLot({ valeur, max, unite, libelle, onChange }: { valeur: number; max: number; unite: string; libelle: string; onChange: (n: number) => void }) {
  const { t } = useTranslation()
  const [texte, setTexte] = useState(String(valeur))
  const [precedente, setPrecedente] = useState(valeur)
  if (valeur !== precedente) {
    setPrecedente(valeur)
    if (Number(texte) !== valeur) setTexte(String(valeur))
  }
  const n = Number(texte)
  const valide = /^\d+$/.test(texte.trim()) && n >= 1 && n <= max
  return (
    <span className="preparation-quantite">
      <input
        className="champ champ-quantite"
        inputMode="numeric"
        aria-label={libelle}
        aria-invalid={!valide}
        value={texte}
        onChange={(e) => {
          setTexte(e.target.value)
          const v = Number(e.target.value)
          if (/^\d+$/.test(e.target.value.trim()) && v >= 1 && v <= max) onChange(v)
        }}
        onBlur={() => setTexte(String(valeur))}
      />
      <span className="muet">{uniteAuPluriel(unite, valeur)}</span>
      {!valide && <span className="sous-texte erreur">{t('preparation.entre', { max })}</span>}
    </span>
  )
}

/** Après la confirmation : l'envoi est parti, le bon de transfert accompagne le colis. */
function EnvoiConfirme({ demande: d }: { demande: DemandeDto }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const message = useErrorMessage()
  const fermer = () => navigate(`/demandes-pharmacies/${d.id}`)

  async function imprimer() {
    try {
      await ouvrirBonTransfert(d)
    } catch (err) {
      toast.erreur(message(err))
    }
  }

  return (
    <>
      <div className="page-entete">
        <h1 className="demande-titre">
          <span className="code">{d.numero}</span> <StatutDemande statut={d.statut} />
        </h1>
      </div>
      <Modal
        open
        titre={t('preparation.envoiConfirme')}
        onClose={fermer}
        pied={
          <>
            <Button onClick={fermer}>{t('commun.fermer')}</Button>
            <Button variant="primary" onClick={imprimer}>
              <Icone nom="imprimer" />
              {t('preparation.imprimer')}
            </Button>
          </>
        }
      >
        <p>{t('preparation.envoiConfirmeTexte', { numero: d.numero, pharmacie: d.emplacementNom })}</p>
      </Modal>
    </>
  )
}
