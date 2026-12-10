import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import Icone from '../../components/Icone'
import ScanInput from '../../components/ScanInput'
import { insererGS } from '../../components/separateurGS'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDateHeure, formatNombre } from '../../format'
import { quantiteLisible, uniteAuPluriel } from '../achats/quantites'
import { CLES_MA_PHARMACIE } from '../ma-pharmacie/api'
import { decoder, type Decodage } from '../receptions/api'
import { afficherCode } from '../receptions/codeAffiche'
import '../receptions/receptions.css'
import { DatePeremption, EtiquetteLot } from '../stock/affichage'
import '../stock/stock.css'
import { CLES_DEMANDES, receptionnerDemande, useDemande, type DemandeDto, type LigneEnvoiDto } from './api'
import { effacerBrouillon, enregistrerBrouillon, lireBrouillon } from './brouillon'
import EcartsReceptionModal, { type MotifEcart } from './EcartsReceptionModal'
import { appliquerScan, ecarts, type ErreurReception, type Recu } from './receptionEnvoi'
import './demandes.css'

const cleBrouillon = (utilisateurId: number, demandeId: number) => `pharma.reception-envoi.v1.${utilisateurId}.${demandeId}`

/** Réception, par la pharmacie du bloc, d'un envoi de la pharmacie centrale : chaque lot est compté. */
export default function ReceptionEnvoiPage() {
  const { t } = useTranslation()
  const { me } = useAuth()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const demande = useDemande(id)
  const cle = cleBrouillon(me?.id ?? 0, id)
  const obsolete = demande.data !== undefined && demande.data.statut !== 'EXPEDIEE'

  useEffect(() => {
    if (obsolete) effacerBrouillon(cle)
  }, [obsolete, cle])

  if (demande.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (demande.isError) {
    const introuvable = demande.error instanceof ApiError && demande.error.status === 404
    return (
      <div className="formulaire">
        <p className="message-erreur">{introuvable ? t('erreurs.DEMANDE_INTROUVABLE') : message(demande.error)}</p>
        <Link to="/a-receptionner">{t('receptionEnvoi.retourListe')}</Link>
      </div>
    )
  }
  if (obsolete) {
    return (
      <div className="formulaire">
        <p className="message-info">{t('receptionEnvoi.dejaRecu')}</p>
        <Link to={`/demandes/${id}`}>{t('receptionEnvoi.voirDemande', { numero: demande.data.numero })}</Link>
      </div>
    )
  }
  return <Reception demande={demande.data} cle={cle} />
}

/** Quantités gardées sur ce poste, limitées aux lots de l'envoi et à ce qui a été envoyé. */
function recuRepris(cle: string, envois: LigneEnvoiDto[]): Recu {
  const garde = lireBrouillon<Recu>(cle)
  if (!garde || typeof garde !== 'object') return {}
  const repris: Recu = {}
  for (const e of envois) {
    const n = garde[e.id]
    if (Number.isInteger(n) && n >= 0 && n <= e.quantiteEnvoyee) repris[e.id] = n
  }
  return repris
}

type RetourScan = { ajoute?: string; erreur?: string }

function Reception({ demande: d, cle }: { demande: DemandeDto; cle: string }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const message = useErrorMessage()
  const [recu, setRecu] = useState<Recu>(() => recuRepris(cle, d.envois))
  const courant = useRef(recu)
  const file = useRef(Promise.resolve())
  const champScan = useRef<HTMLInputElement | null>(null)
  const champsRecu = useRef(new Map<number, HTMLInputElement>())
  const [actif, setActif] = useState<{ id: number; fois: number } | null>(null)
  const [retour, setRetour] = useState<RetourScan | null>(null)
  const [confirmation, setConfirmation] = useState<'conforme' | 'ecarts' | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  // Après un scan, le reçu du lot est sélectionné : on peut taper le nombre compté d'unités en vrac.
  useEffect(() => {
    if (!actif) return
    const champ = champsRecu.current.get(actif.id)
    champ?.focus()
    champ?.select()
  }, [actif])

  function appliquer(r: Recu) {
    courant.current = r
    setRecu(r)
    enregistrerBrouillon(cle, r, Object.keys(r).length === 0)
  }

  function texteErreur(erreur: ErreurReception, dec: Decodage, valeur: string) {
    if (erreur !== 'CODE_INCONNU') return t(`receptionEnvoi.erreurs.${erreur}`)
    if (dec.type === 'INVALIDE') return t('reception.avertissements.CODE_INVALIDE', { valeur: afficherCode(valeur) })
    return t(dec.type === 'HIBC_SECONDAIRE' ? 'scan.secondaire' : 'scan.inconnu', { valeur: afficherCode(valeur) })
  }

  function scanner(valeur: string) {
    file.current = file.current.then(async () => {
      setRetour(null)
      let dec: Decodage
      try {
        dec = await decoder(valeur)
      } catch (e) {
        setRetour({ erreur: `${t('reception.avertissements.decodage', { valeur: afficherCode(valeur) })} ${message(e)}` })
        return
      }
      const r = appliquerScan(d.envois, courant.current, dec)
      if (!r.ok) {
        setRetour({ erreur: texteErreur(r.erreur, dec, valeur) })
        return
      }
      const ligne = d.envois.find((e) => e.id === r.ligneEnvoiId)
      appliquer(r.recu)
      if (ligne) {
        const quantite = quantiteLisible(t, r.ajoute, ligne.unitesParBoite, ligne.uniteBase)
        setRetour({ ajoute: t('receptionEnvoi.ajoute', { quantite, produit: ligne.produitNom, lot: ligne.numeroLot }) })
      }
      setActif((a) => ({ id: r.ligneEnvoiId, fois: (a?.fois ?? 0) + 1 }))
    })
  }

  async function receptionner(motifs: Record<number, MotifEcart>) {
    setEnvoi(true)
    setErreur(null)
    const r = courant.current
    const lignes = d.envois.map((e) => {
      const quantiteRecue = r[e.id] ?? 0
      const m = quantiteRecue < e.quantiteEnvoyee ? motifs[e.id] : undefined
      const motif = m && m.motif !== '' ? m.motif : null
      return { ligneEnvoiId: e.id, quantiteRecue, motif, motifTexte: motif === 'AUTRE' ? m?.texte.trim() || null : null }
    })
    const avecEcart = lignes.some((l) => l.motif !== null)
    try {
      const resultat = await receptionnerDemande(d.id, { lignes })
      effacerBrouillon(cle)
      toast.succes(t(avecEcart ? 'receptionEnvoi.confirmeeEcart' : 'receptionEnvoi.confirmee'))
      navigate(`/demandes/${d.id}`)
      client.setQueryData(CLES_DEMANDES.detail(d.id), resultat)
      await Promise.all([
        client.invalidateQueries({ queryKey: CLES_DEMANDES.tout }),
        client.invalidateQueries({ queryKey: CLES_MA_PHARMACIE.tout }),
      ])
    } catch (err) {
      setEnvoi(false)
      setConfirmation(null)
      setErreur(message(err))
      if (err instanceof ApiError && err.code === 'DEMANDE_STATUT_INVALIDE') {
        await client.invalidateQueries({ queryKey: CLES_DEMANDES.detail(d.id) })
      }
    }
  }

  const listeEcarts = ecarts(d.envois, recu)

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/a-receptionner">{t('aReceptionner.titre')}</Link>
          </p>
          <h1 className="demande-titre">
            {t('receptionEnvoi.titre', { numero: d.numero })}
            {d.urgent && <Badge ton="danger">{t('demandes.urgent')}</Badge>}
          </h1>
          {d.expedieeLe && (
            <p className="page-intro">{t('receptionEnvoi.expediee', { date: formatDateHeure(d.expedieeLe), nom: d.expedieePar ?? '' })}</p>
          )}
        </div>
        <div className="page-actions">
          <Button
            variant="primary"
            disabled={envoi}
            onClick={() => setConfirmation(ecarts(d.envois, courant.current).length === 0 ? 'conforme' : 'ecarts')}
          >
            <Icone nom="reception" />
            {t('receptionEnvoi.confirmer')}
          </Button>
        </div>
      </div>

      <p className="demande-intro">{t('receptionEnvoi.intro')}</p>

      <div className="zone-scan">
        <ScanInput ref={champScan} onScan={scanner} garderFocus disabled={envoi} placeholder={t('receptionEnvoi.scanPlaceholder')} />
      </div>
      <div aria-live="polite">{retour?.ajoute && <p className="message-succes-scan">{retour.ajoute}</p>}</div>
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
        <table className="table table-reception-envoi">
          <caption className="visually-hidden">{t('receptionEnvoi.titre', { numero: d.numero })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('demandes.produit')}</th>
              <th scope="col">{t('mouvements.lot')}</th>
              <th scope="col">{t('maPharmacie.peremption')}</th>
              <th scope="col" className="fin">
                {t('demandes.envoye')}
              </th>
              <th scope="col">{t('demandes.recu')}</th>
            </tr>
          </thead>
          <tbody>
            {d.envois.map((e) => {
              const n = recu[e.id] ?? 0
              const lisible = (q: number) => quantiteLisible(t, q, e.unitesParBoite, e.uniteBase)
              return (
                <tr key={e.id} className={actif?.id === e.id ? 'ligne-active' : undefined}>
                  <td>
                    <strong>{e.produitNom}</strong>
                  </td>
                  <td>
                    <EtiquetteLot numero={e.numeroLot} />
                    <span className="sous-texte code">{e.codeLot}</span>
                  </td>
                  <td>
                    <DatePeremption iso={e.datePeremption} />
                  </td>
                  <td className="fin">
                    {lisible(e.quantiteEnvoyee)}
                    {e.unitesParBoite > 1 && e.quantiteEnvoyee >= e.unitesParBoite && (
                      <span className="sous-texte">{`${formatNombre(e.quantiteEnvoyee)} ${uniteAuPluriel(e.uniteBase, e.quantiteEnvoyee)}`}</span>
                    )}
                  </td>
                  <td>
                    <ChampRecu
                      ligne={e}
                      valeur={n}
                      libelle={t('receptionEnvoi.recuDe', { produit: e.produitNom, lot: e.numeroLot })}
                      champ={(el) => {
                        if (el) champsRecu.current.set(e.id, el)
                        else champsRecu.current.delete(e.id)
                      }}
                      onChange={(q) => appliquer({ ...courant.current, [e.id]: q })}
                      onScan={scanner}
                      champScan={champScan}
                    />
                    {n > 0 && n < e.quantiteEnvoyee && (
                      <span className="sous-texte">{t('receptionEnvoi.manque', { quantite: lisible(e.quantiteEnvoyee - n) })}</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={confirmation === 'conforme'}
        titre={t('receptionEnvoi.titre', { numero: d.numero })}
        message={t('receptionEnvoi.conforme')}
        libelleConfirmer={t('receptionEnvoi.confirmer')}
        enCours={envoi}
        onConfirmer={() => receptionner({})}
        onAnnuler={() => setConfirmation(null)}
      />
      {confirmation === 'ecarts' && (
        <EcartsReceptionModal ecarts={listeEcarts} enCours={envoi} onConfirmer={receptionner} onAnnuler={() => setConfirmation(null)} />
      )}
    </>
  )
}

/**
 * Nombre reçu d'un lot, validé en quittant le champ ou par Entrée (qui rend la main au lecteur).
 * Un code-barres lu alors que ce champ a le curseur est traité comme un scan, pas comme un nombre.
 */
function ChampRecu({
  ligne,
  valeur,
  libelle,
  champ,
  onChange,
  onScan,
  champScan,
}: {
  ligne: LigneEnvoiDto
  valeur: number
  libelle: string
  champ: (el: HTMLInputElement | null) => void
  onChange: (n: number) => void
  onScan: (code: string) => void
  champScan: RefObject<HTMLInputElement | null>
}) {
  const { t } = useTranslation()
  const [texte, setTexte] = useState(String(valeur))
  const [precedente, setPrecedente] = useState(valeur)
  if (valeur !== precedente) {
    setPrecedente(valeur)
    setTexte(String(valeur))
  }
  const brut = texte.trim()
  const n = Number(brut)
  const valide = /^\d+$/.test(brut) && n <= ligne.quantiteEnvoyee

  function valider() {
    if (valide) {
      if (n !== valeur) onChange(n)
    } else setTexte(String(valeur))
  }

  function touche(e: KeyboardEvent<HTMLInputElement>) {
    // Le lecteur peut écrire ici : ses séparateurs GS1 sont gardés comme dans le champ de lecture.
    if (insererGS(e)) {
      setTexte(e.currentTarget.value)
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (valide) {
      valider()
      champScan.current?.focus()
    } else if (brut.length >= 4) {
      // Lecture faite ici : on garde le nombre d'avant, on rend la main au champ de lecture et on traite le scan.
      setTexte(String(valeur))
      champScan.current?.focus()
      onScan(brut)
    }
  }

  return (
    <span className="saisie-quantite">
      <input
        ref={champ}
        className="champ champ-quantite"
        inputMode="numeric"
        autoComplete="off"
        aria-label={libelle}
        aria-invalid={!valide}
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        onKeyDown={touche}
        onBlur={valider}
      />
      <span className="muet">{uniteAuPluriel(ligne.uniteBase, valide ? n : valeur)}</span>
      {!valide && brut.length < 4 && <span className="sous-texte erreur">{t('receptionEnvoi.entre', { max: ligne.quantiteEnvoyee })}</span>}
    </span>
  )
}
