import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { texteOuNull } from '../../components/formulaire'
import Icone from '../../components/Icone'
import Modal from '../../components/Modal'
import ScanInput from '../../components/ScanInput'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { aujourdhuiIso, formatDate, formatMontant, formatNombre } from '../../format'
import { CLES_BONS, useBon, useBons } from '../achats/api'
import { useFournisseurs } from '../fournisseurs/api'
import ProduitForm from '../produits/ProduitForm'
import { creerReception, decoder, lignesEtiquettesReception, type ModeQuantite, type ReceptionDto } from './api'
import { effacerBrouillon, enregistrerBrouillon, lireBrouillon, type EnteteReception } from './brouillon'
import ChoixProduit from '../produits/ChoixProduit'
import { afficherCode } from './codeAffiche'
import { comparerAuBon } from './comparaisonBon'
import EtiquettesDialog from './EtiquettesDialog'
import LierCodeModal from './LierCodeModal'
import { ETAT_INITIAL, lignesReducer, prixNombre, reprendreLignes, validerLignes, type LigneBrouillon } from './lignesReception'
import PanneauBon from './PanneauBon'
import './receptions.css'

/** Champ de la ligne concerné par chaque erreur, pour le signaler sur la bonne case. */
const CHAMP_ERREUR: Record<string, keyof LigneBrouillon> = {
  'reception.erreurs.lotRequis': 'numeroLot',
  'erreurs.LIGNES_EN_DOUBLE': 'numeroLot',
  'reception.erreurs.peremptionRequise': 'datePeremption',
  'erreurs.PRODUIT_PERIME': 'datePeremption',
  'reception.erreurs.quantite': 'quantite',
  'reception.erreurs.prix': 'prixUnitaire',
}

/** Prix converti quand la ligne passe de la boîte à l'unité (ou l'inverse). */
function convertirPrix(prix: string, unitesParBoite: number, vers: ModeQuantite): string {
  const n = prixNombre(prix)
  if (!prix.trim() || Number.isNaN(n)) return prix
  return vers === 'BOITE' ? (n * unitesParBoite).toFixed(2) : String(Number((n / unitesParBoite).toFixed(4)))
}

const enteteVide = (): EnteteReception => ({ fournisseurId: '', bonDemandeId: '', numeroBl: '', dateReception: aujourdhuiIso() })

/** Bons qu'une livraison peut encore honorer. */
const STATUTS_RECEPTIONNABLES = ['ENVOYE', 'RECU_PARTIEL'] as const

export default function NouvelleReceptionPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const client = useQueryClient()
  const message = useErrorMessage()
  const fournisseurs = useFournisseurs()
  const utilisateurId = useAuth().me?.id ?? 0
  // Une réception laissée en cours (menu, rechargement, onglet fermé) est reprise au retour.
  const [repris] = useState(() => lireBrouillon(utilisateurId))
  const [lignesReprises, setLignesReprises] = useState(repris?.lignes.length ?? 0)
  const [confirmerVider, setConfirmerVider] = useState(false)
  const [remises, setRemises] = useState(0)
  const champScan = useRef<HTMLInputElement>(null)
  const [entete, setEntete] = useState<EnteteReception>(() => repris?.entete ?? enteteVide())
  const [etat, dispatch] = useReducer(lignesReducer, repris, (b) => (b ? reprendreLignes(b.lignes) : ETAT_INITIAL))
  const [dernierCode, setDernierCode] = useState('')
  const [erreurScan, setErreurScan] = useState<unknown>(null)
  const [tentative, setTentative] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<unknown>(null)
  const [enregistree, setEnregistree] = useState<ReceptionDto | null>(null)
  const [sansCode, setSansCode] = useState<'chercher' | 'creer' | null>(null)
  // Les scans sont traités dans l'ordre de lecture, même si le serveur répond dans le désordre.
  const file = useRef<Promise<void>>(Promise.resolve())
  const avecFournisseur = entete.fournisseurId !== ''
  const bons = useBons({ fournisseurId: Number(entete.fournisseurId) || undefined, statuts: [...STATUTS_RECEPTIONNABLES], size: 50 }, avecFournisseur)
  const bonChoisi = useBon(Number(entete.bonDemandeId), entete.bonDemandeId !== '')
  const bon = entete.bonDemandeId !== '' ? bonChoisi.data : undefined
  const comparaison = useMemo(() => (bon ? comparerAuBon(bon.lignes, etat.lignes) : null), [bon, etat.lignes])

  useEffect(() => {
    if (enregistree === null) enregistrerBrouillon(utilisateurId, { entete, lignes: etat.lignes })
  }, [utilisateurId, entete, etat.lignes, enregistree])

  // Après « Recommencer », le bouton qui avait ouvert la confirmation a disparu : le curseur revient au lecteur.
  useEffect(() => {
    if (remises > 0) champScan.current?.focus()
  }, [remises])

  function recommencer() {
    dispatch({ type: 'vider' })
    setEntete(enteteVide())
    setTentative(false)
    setErreur(null)
    setLignesReprises(0)
    setConfirmerVider(false)
    setRemises((n) => n + 1)
  }

  const aujourdhui = aujourdhuiIso()
  const erreursLignes = tentative ? validerLignes(etat.lignes, aujourdhui) : {}
  const fournisseurManquant = tentative && !entete.fournisseurId
  const total = etat.lignes.reduce((s, l) => s + (Number.isInteger(l.quantite) ? l.quantite : 0) * (prixNombre(l.prixUnitaire) || 0), 0)
  const boites = etat.lignes.reduce(
    (s, l) => s + (Number.isInteger(l.quantite) ? (l.mode === 'BOITE' ? l.quantite : Math.ceil(l.quantite / l.produit.unitesParBoite)) : 0),
    0,
  )

  function scanner(valeur: string) {
    file.current = file.current.then(async () => {
      setDernierCode(valeur)
      setErreurScan(null)
      try {
        dispatch({ type: 'scan', decodage: await decoder(valeur) })
      } catch (e) {
        setErreurScan(e)
      }
    })
  }

  const modifier = (cle: string, champs: Partial<LigneBrouillon>) => dispatch({ type: 'modifier', cle, champs })

  async function valider() {
    setTentative(true)
    setErreur(null)
    const erreurs = validerLignes(etat.lignes, aujourdhui)
    if (!entete.fournisseurId || etat.lignes.length === 0 || Object.keys(erreurs).length > 0) return
    setEnvoi(true)
    try {
      const reception = await creerReception({
        fournisseurId: Number(entete.fournisseurId),
        numeroBl: texteOuNull(entete.numeroBl),
        dateReception: entete.dateReception,
        bonDemandeId: entete.bonDemandeId ? Number(entete.bonDemandeId) : null,
        lignes: etat.lignes.map((l) => ({
          produitId: l.produit.id,
          numeroLot: l.numeroLot.trim(),
          datePeremption: l.datePeremption,
          mode: l.mode,
          quantite: l.quantite,
          prixUnitaire: prixNombre(l.prixUnitaire),
          codeSource: l.codeSource,
        })),
      })
      effacerBrouillon(utilisateurId)
      for (const cle of ['stock', 'mouvements', 'receptions', 'bons']) void client.invalidateQueries({ queryKey: [cle] })
      toast.succes(t('reception.enregistree', { numero: reception.numero }))
      setEnregistree(reception)
    } catch (e) {
      setErreur(e)
      // Bon reçu, clôturé ou annulé entre-temps : on le retire et la liste se met à jour.
      if (e instanceof ApiError && e.code === 'BON_NON_RECEPTIONNABLE') {
        setEntete((avant) => ({ ...avant, bonDemandeId: '' }))
        void client.invalidateQueries({ queryKey: CLES_BONS.tous })
      }
    } finally {
      setEnvoi(false)
    }
  }

  const messageBloquant =
    tentative && etat.lignes.length === 0
      ? t('reception.erreurs.aucuneLigne')
      : Object.keys(erreursLignes).length > 0
        ? t('reception.erreurs.aCorriger')
        : null

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('reception.nouvelle')}</h1>
          <p>{t('reception.intro')}</p>
        </div>
      </div>

      {lignesReprises > 0 && etat.lignes.length > 0 && (
        <div className="bandeau-reprise" role="status">
          <p>{t('reception.brouillon.repris', { n: formatNombre(lignesReprises) })}</p>
          <Button taille="petite" onClick={() => setConfirmerVider(true)}>
            {t('reception.brouillon.recommencer')}
          </Button>
        </div>
      )}

      <section className="panneau entete-reception" aria-label={t('reception.nouvelle')}>
        <Field label={t('reception.fournisseur')} requis error={fournisseurManquant ? t('reception.erreurs.fournisseurRequis') : null}>
          <select value={entete.fournisseurId} onChange={(e) => setEntete({ ...entete, fournisseurId: e.target.value, bonDemandeId: '' })}>
            <option value="">{t('reception.choisirFournisseur')}</option>
            {(fournisseurs.data ?? [])
              .filter((f) => f.actif)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nom}
                </option>
              ))}
          </select>
        </Field>
        <Field label={t('reception.bonDemande')} hint={avecFournisseur ? t('reception.bonAide') : undefined}>
          <select
            value={entete.bonDemandeId}
            onChange={(e) => setEntete({ ...entete, bonDemandeId: e.target.value })}
            disabled={!avecFournisseur}
          >
            <option value="">{t('reception.sansBon')}</option>
            {/* Pendant le rechargement, les bons affichés seraient ceux du fournisseur précédent. */}
            {(avecFournisseur && !bons.isPlaceholderData ? (bons.data?.content ?? []) : []).map((b) => (
              <option key={b.id} value={b.id}>
                {t('reception.bonOption', { numero: b.numero, date: formatDate(b.dateBon) })}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('reception.numeroBl')}>
          <input value={entete.numeroBl} onChange={(e) => setEntete({ ...entete, numeroBl: e.target.value })} maxLength={60} />
        </Field>
        <Field label={t('reception.dateReception')} requis>
          <input
            type="date"
            value={entete.dateReception}
            max={aujourdhui}
            onChange={(e) => setEntete({ ...entete, dateReception: e.target.value })}
          />
        </Field>
      </section>

      {bon && comparaison && <PanneauBon bon={bon} lignes={comparaison.lignes} />}

      <div className="zone-scan">
        <ScanInput ref={champScan} onScan={scanner} garderFocus disabled={enregistree !== null} placeholder={t('reception.scanPlaceholder')} />
        <Button onClick={() => setSansCode('chercher')} disabled={enregistree !== null}>
          <Icone nom="plus" />
          {t('reception.ajouterSansCode')}
        </Button>
      </div>
      {etat.avertissement && (
        <p className="message-alerte-scan" role="alert">
          {t(`reception.avertissements.${etat.avertissement}`, { valeur: afficherCode(dernierCode) })}
        </p>
      )}
      {erreurScan !== null && (
        <p className="message-erreur" role="alert">
          {t('reception.avertissements.decodage', { valeur: afficherCode(dernierCode) })} {message(erreurScan)}
        </p>
      )}

      {etat.lignes.length === 0 ? (
        <div className="table-vide">
          <EmptyState titre={t('reception.vide')} texte={t('reception.videTexte')} />
        </div>
      ) : (
        <div className="table-conteneur">
          <table className="table table-reception">
            <caption className="visually-hidden">{t('reception.nouvelle')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('reception.produit')}</th>
                <th scope="col">{t('reception.lot')}</th>
                <th scope="col">{t('reception.peremption')}</th>
                <th scope="col">{t('reception.conditionnement')}</th>
                <th scope="col">{t('reception.quantite')}</th>
                <th scope="col">{t('reception.prixUnitaire')}</th>
                <th scope="col" className="fin">
                  {t('reception.montant')}
                </th>
                <th scope="col">
                  <span className="visually-hidden">{t('commun.actions')}</span>
                </th>
              </tr>
            </thead>
            {etat.lignes.map((l) => (
              <LigneReception
                key={l.cle}
                ligne={l}
                active={l.cle === etat.active}
                horsBon={comparaison?.horsBon.has(l.produit.id) ?? false}
                erreurs={erreursLignes[l.cle] ?? []}
                aujourdhui={aujourdhui}
                onModifier={(champs) => modifier(l.cle, champs)}
                onRetirer={() => dispatch({ type: 'supprimer', cle: l.cle })}
              />
            ))}
            <tfoot>
              <tr>
                <td colSpan={6}>{t('reception.resume', { lignes: formatNombre(etat.lignes.length), boites: formatNombre(boites) })}</td>
                <td className="fin">
                  <strong>{formatMontant(total)}</strong>
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {messageBloquant && (
        <p className="message-erreur" role="alert">
          {messageBloquant}
        </p>
      )}
      {erreur !== null && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}
      <div className="page-actions fin-actions actions-reception">
        <Button variant="primary" onClick={valider} disabled={envoi || enregistree !== null}>
          {t('reception.valider')}
        </Button>
      </div>

      {etat.aResoudre && (
        <LierCodeModal
          decodage={etat.aResoudre}
          onAnnuler={() => dispatch({ type: 'resolu' })}
          onResolu={(valeur) => {
            dispatch({ type: 'resolu' })
            scanner(valeur)
          }}
        />
      )}
      {sansCode && (
        <Modal open titre={t('reception.sansCode.titre')} onClose={() => setSansCode(null)} taille="large">
          {sansCode === 'chercher' ? (
            <div className="formulaire">
              <ChoixProduit
                libelleAction={t('reception.sansCode.ajouter')}
                onChoisir={(p) => {
                  dispatch({ type: 'ajouterProduit', produit: p })
                  setSansCode(null)
                }}
              />
              <div>
                <Button variant="ghost" onClick={() => setSansCode('creer')}>
                  <Icone nom="plus" />
                  {t('reception.sansCode.creer')}
                </Button>
              </div>
            </div>
          ) : (
            <ProduitForm
              onEnregistre={(p) => {
                dispatch({ type: 'ajouterProduit', produit: p })
                setSansCode(null)
              }}
              onAnnuler={() => setSansCode('chercher')}
            />
          )}
        </Modal>
      )}
      <ConfirmDialog
        open={confirmerVider}
        titre={t('reception.brouillon.confirmerTitre')}
        message={t('reception.brouillon.confirmerTexte', { n: formatNombre(etat.lignes.length) })}
        libelleConfirmer={t('reception.brouillon.confirmer')}
        danger
        onConfirmer={recommencer}
        onAnnuler={() => setConfirmerVider(false)}
      />
      {enregistree && <EtiquettesDialog lignes={lignesEtiquettesReception(enregistree)} onFermer={() => navigate(`/receptions/${enregistree.id}`)} />}
    </>
  )
}

type LigneProps = {
  ligne: LigneBrouillon
  active: boolean
  horsBon: boolean
  erreurs: string[]
  aujourdhui: string
  onModifier: (champs: Partial<LigneBrouillon>) => void
  onRetirer: () => void
}

function LigneReception({ ligne: l, active, horsBon, erreurs, aujourdhui, onModifier, onRetirer }: LigneProps) {
  const { t } = useTranslation()
  const invalide = (champ: keyof LigneBrouillon) => erreurs.some((e) => CHAMP_ERREUR[e] === champ) || undefined
  const upb = l.produit.unitesParBoite
  const nom = l.produit.nom
  const unites = l.mode === 'BOITE' && Number.isInteger(l.quantite) ? l.quantite * upb : null
  const idErreurs = `erreurs-${l.cle}`
  const decrit = erreurs.length > 0 ? idErreurs : undefined
  const montant = (Number.isInteger(l.quantite) ? l.quantite : 0) * (prixNombre(l.prixUnitaire) || 0)

  return (
    <tbody className={active ? 'ligne-active' : undefined}>
      <tr>
        <td>
          <div className="cellule-produit">
            <strong>{nom}</strong>
            <span>
              <span className="code">{l.produit.code}</span>
              {upb > 1 ? `, ${t('produits.parBoite', { n: upb })} ${l.produit.uniteBase}` : ''}
            </span>
            <span className="origine">
              <Badge>{t(`reception.sources.${l.codeSource}`)}</Badge>
              {horsBon && <Badge ton="alerte">{t('reception.horsBon')}</Badge>}
            </span>
          </div>
        </td>
        <td>
          <input
            className="champ-lot"
            value={l.numeroLot}
            onChange={(e) => onModifier({ numeroLot: e.target.value })}
            maxLength={40}
            placeholder={t('reception.aSaisir')}
            aria-label={`${t('reception.lot')}, ${nom}`}
            aria-invalid={invalide('numeroLot')}
            aria-describedby={decrit}
            autoComplete="off"
            spellCheck={false}
          />
        </td>
        <td>
          <input
            type="date"
            value={l.datePeremption}
            min={aujourdhui}
            onChange={(e) => onModifier({ datePeremption: e.target.value })}
            aria-label={`${t('reception.peremption')}, ${nom}`}
            aria-invalid={invalide('datePeremption')}
            aria-describedby={decrit}
          />
        </td>
        <td>
          {upb > 1 ? (
            <div className="bascule bascule-petite" role="group" aria-label={`${t('reception.conditionnement')}, ${nom}`}>
              {(['BOITE', 'UNITE'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={l.mode === m}
                  onClick={() => l.mode !== m && onModifier({ mode: m, prixUnitaire: convertirPrix(l.prixUnitaire, upb, m) })}
                >
                  {t(`reception.${m}`)}
                </button>
              ))}
            </div>
          ) : (
            <span>{l.produit.uniteBase}</span>
          )}
        </td>
        <td>
          <input
            className="champ-nombre"
            value={Number.isNaN(l.quantite) ? '' : String(l.quantite)}
            onChange={(e) => onModifier({ quantite: /^\d+$/.test(e.target.value) ? Number(e.target.value) : Number.NaN })}
            inputMode="numeric"
            aria-label={`${t('reception.quantite')}, ${nom}`}
            aria-invalid={invalide('quantite')}
            aria-describedby={decrit}
          />
          {unites !== null && upb > 1 && (
            <span className="sous-texte">{t('reception.equivalent', { n: formatNombre(unites), unite: l.produit.uniteBase })}</span>
          )}
        </td>
        <td>
          <input
            className="champ-prix"
            value={l.prixUnitaire}
            onChange={(e) => onModifier({ prixUnitaire: e.target.value })}
            inputMode="decimal"
            aria-label={`${t('reception.prixUnitaire')}, ${nom}`}
            aria-invalid={invalide('prixUnitaire')}
            aria-describedby={decrit}
          />
          <span className="sous-texte">
            {l.mode === 'BOITE' && upb > 1 ? t('reception.parBoite') : t('reception.parUnite', { unite: l.produit.uniteBase })}
          </span>
        </td>
        <td className="fin">{formatMontant(montant)}</td>
        <td>
          <Button taille="petite" variant="ghost" onClick={onRetirer} aria-label={t('reception.retirerLigne', { nom })}>
            {t('reception.retirer')}
          </Button>
        </td>
      </tr>
      {erreurs.length > 0 && (
        <tr className="ligne-erreurs">
          <td colSpan={8} id={idErreurs}>
            {erreurs.map((e) => t(e)).join(' ')}
          </td>
        </tr>
      )}
    </tbody>
  )
}
