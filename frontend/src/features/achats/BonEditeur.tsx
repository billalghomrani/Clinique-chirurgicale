import { useQueryClient } from '@tanstack/react-query'
import { useReducer, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { champsErreur, texteOuNull } from '../../components/formulaire'
import Icone from '../../components/Icone'
import Modal from '../../components/Modal'
import ScanInput from '../../components/ScanInput'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { aujourdhuiIso, formatNombre } from '../../format'
import ChoixProduit from '../produits/ChoixProduit'
import { decoder } from '../receptions/api'
import { annulerBon, CLES_BONS, creerBon, modifierBon, type BonDto } from './api'
import {
  ETAT_INITIAL_BON,
  etatDepuisBon,
  lignesBonReducer,
  quantiteValide,
  unitesLigne,
  type LigneBonSaisie,
} from './lignesBon'
import { quantiteLisible, uniteAuPluriel } from './quantites'
import StatutBonBadge from './StatutBon'
import './achats.css'

/** Saisie d'un bon en brouillon : nouveau (sans {@code bon}) ou repris pour modification. */
export default function BonEditeur({ bon }: { bon?: BonDto }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const navigate = useNavigate()
  const aujourdhui = aujourdhuiIso()
  const [entete, setEntete] = useState({
    numero: bon?.numero ?? '',
    dateBon: bon?.dateBon ?? aujourdhui,
    note: bon?.note ?? '',
  })
  const [etat, dispatch] = useReducer(lignesBonReducer, bon, (b) => (b ? etatDepuisBon(b) : ETAT_INITIAL_BON))
  const [erreur, setErreur] = useState<unknown>(null)
  const [erreurScan, setErreurScan] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [choix, setChoix] = useState(false)
  const [annulation, setAnnulation] = useState(false)
  const file = useRef(Promise.resolve())
  const champs = champsErreur(erreur)
  const lignesValides = etat.lignes.every(quantiteValide)
  const numeroManquant = entete.numero.trim() === ''
  const bloque = envoi || numeroManquant || !lignesValides

  function scanner(valeur: string) {
    file.current = file.current.then(async () => {
      setErreurScan(null)
      try {
        const decodage = await decoder(valeur)
        if (decodage.produit) dispatch({ type: 'ajouter', produit: decodage.produit })
        else setErreurScan(t('erreurs.PRODUIT_INCONNU_BON'))
      } catch (e) {
        setErreurScan(message(e))
      }
    })
  }

  async function enregistrer(): Promise<BonDto | null> {
    if (bloque) return null
    setEnvoi(true)
    setErreur(null)
    const req = {
      numero: entete.numero.trim(),
      dateBon: entete.dateBon,
      fournisseurId: bon?.fournisseurId ?? null,
      note: texteOuNull(entete.note),
      lignes: etat.lignes.map((l) => ({ produitId: l.produit.id, mode: l.mode, quantite: l.quantite })),
    }
    try {
      const enregistre = bon ? await modifierBon(bon.id, req) : await creerBon(req)
      client.setQueryData(CLES_BONS.detail(enregistre.id), enregistre)
      await client.invalidateQueries({ queryKey: ['bons', 'liste'] })
      return enregistre
    } catch (err) {
      setErreur(err)
      return null
    } finally {
      setEnvoi(false)
    }
  }

  async function sauvegarder() {
    const enregistre = await enregistrer()
    if (!enregistre) return
    toast.succes(t('achats.editeur.enregistre'))
    navigate(`/achats/${enregistre.id}`, { replace: true })
  }

  async function versFournisseur() {
    const enregistre = await enregistrer()
    if (enregistre) navigate(`/achats/${enregistre.id}/fournisseur`)
  }

  async function annuler() {
    if (!bon) return
    setEnvoi(true)
    try {
      client.setQueryData(CLES_BONS.detail(bon.id), await annulerBon(bon.id))
      await client.invalidateQueries({ queryKey: ['bons', 'liste'] })
      toast.succes(t('achats.editeur.annule'))
      navigate('/achats')
    } catch (err) {
      toast.erreur(message(err))
      setEnvoi(false)
      setAnnulation(false)
    }
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/achats">{t('achats.titre')}</Link>
          </p>
          <h1>
            {bon ? t('achats.editeur.titreBrouillon', { numero: bon.numero }) : t('achats.editeur.titreNouveau')}{' '}
            {bon && <StatutBonBadge statut={bon.statut} />}
          </h1>
        </div>
      </div>

      <section className="panneau" aria-labelledby="bon-entete">
        <h2 id="bon-entete" className="panneau-titre">
          {t('achats.editeur.entete')}
        </h2>
        <div className="grille-champs bon-entete">
          <Field label={t('achats.numero')} requis hint={t('achats.numeroAide')} error={champs.numero}>
            <input
              value={entete.numero}
              onChange={(e) => setEntete({ ...entete, numero: e.target.value })}
              maxLength={40}
              placeholder="BC-046-2026"
              autoComplete="off"
              autoFocus={!bon}
            />
          </Field>
          <Field label={t('achats.date')} requis error={champs.dateBon}>
            <input
              type="date"
              value={entete.dateBon}
              max={aujourdhui}
              onChange={(e) => setEntete({ ...entete, dateBon: e.target.value })}
            />
          </Field>
          <Field label={t('achats.note')} hint={t('achats.noteAide')} error={champs.note} className="bon-note">
            <input value={entete.note} onChange={(e) => setEntete({ ...entete, note: e.target.value })} maxLength={2000} />
          </Field>
        </div>
      </section>

      <section className="panneau" aria-labelledby="bon-produits">
        <div className="bon-produits-entete">
          <h2 id="bon-produits">{t('achats.editeur.produits')}</h2>
          {etat.lignes.length > 0 && (
            <span className="muet">{t('achats.editeur.resume', { count: etat.lignes.length })}</span>
          )}
        </div>
        <div className="bon-scan">
          <ScanInput onScan={scanner} placeholder={t('achats.editeur.scanPlaceholder')} />
          <Button onClick={() => setChoix(true)}>
            <Icone nom="plus" />
            {t('achats.editeur.ajouterProduit')}
          </Button>
        </div>
        {erreurScan && (
          <p className="message-erreur" role="alert">
            {erreurScan}
          </p>
        )}
        {etat.lignes.length === 0 ? (
          <div className="table-vide">
            <EmptyState titre={t('achats.editeur.vide')} texte={t('achats.editeur.videTexte')} />
          </div>
        ) : (
          <div className="table-conteneur">
            <table className="table table-bon">
              <caption className="visually-hidden">{t('achats.editeur.produits')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('achats.editeur.produit')}</th>
                  <th scope="col">{t('achats.editeur.quantite')}</th>
                  <th scope="col">{t('achats.editeur.unite')}</th>
                  <th scope="col">{t('achats.editeur.equivalent')}</th>
                  <th scope="col">
                    <span className="visually-hidden">{t('commun.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {etat.lignes.map((l) => (
                  <LigneBon
                    key={l.produit.id}
                    ligne={l}
                    active={l.produit.id === etat.active}
                    onModifier={(champs) => dispatch({ type: 'modifier', produitId: l.produit.id, champs })}
                    onRetirer={() => dispatch({ type: 'retirer', produitId: l.produit.id })}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {erreur !== null && Object.keys(champs).length === 0 && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}

      <div className="bon-actions">
        {bon && (
          <Button variant="ghost" onClick={() => setAnnulation(true)} disabled={envoi}>
            {t('achats.editeur.annuler')}
          </Button>
        )}
        <div className="bon-actions-fin">
          <Button onClick={sauvegarder} disabled={bloque}>
            {t('achats.editeur.enregistrer')}
          </Button>
          <Button
            variant="primary"
            onClick={versFournisseur}
            disabled={bloque || etat.lignes.length === 0}
            title={etat.lignes.length === 0 ? t('achats.editeur.sansLigne') : undefined}
          >
            {t('achats.editeur.choisirFournisseur')}
          </Button>
        </div>
      </div>

      {choix && (
        <Modal open titre={t('achats.editeur.choixTitre')} onClose={() => setChoix(false)}>
          <ChoixProduit
            libelleAction={t('achats.editeur.ajouter')}
            onChoisir={(p) => {
              dispatch({ type: 'ajouter', produit: p })
              setChoix(false)
            }}
          />
        </Modal>
      )}
      {bon && (
        <ConfirmDialog
          open={annulation}
          titre={t('achats.editeur.annulerTitre')}
          message={t('achats.editeur.annulerMessage', { numero: bon.numero })}
          libelleConfirmer={t('achats.editeur.annuler')}
          danger
          enCours={envoi}
          onConfirmer={annuler}
          onAnnuler={() => setAnnulation(false)}
        />
      )}
    </>
  )
}

type LigneProps = {
  ligne: LigneBonSaisie
  active: boolean
  onModifier: (champs: Partial<Pick<LigneBonSaisie, 'mode' | 'quantite'>>) => void
  onRetirer: () => void
}

function LigneBon({ ligne: l, active, onModifier, onRetirer }: LigneProps) {
  const { t } = useTranslation()
  const nom = l.produit.nom
  const upb = l.produit.unitesParBoite
  const valide = quantiteValide(l)
  const unites = unitesLigne(l)
  const equivalent = !valide || upb <= 1
    ? ''
    : l.mode === 'BOITE'
      ? `${formatNombre(unites)} ${uniteAuPluriel(l.produit.uniteBase, unites)}`
      : quantiteLisible(t, unites, upb, l.produit.uniteBase)

  return (
    <tr className={active ? 'ligne-active' : undefined}>
      <td>
        <div className="cellule-produit">
          <strong>{nom}</strong>
          <span>
            <span className="code">{l.produit.code}</span>
            {l.produit.formeDosage ? `, ${l.produit.formeDosage}` : ''}
          </span>
        </div>
      </td>
      <td>
        <input
          className="champ-quantite"
          value={Number.isNaN(l.quantite) ? '' : String(l.quantite)}
          onChange={(e) => onModifier({ quantite: /^\d+$/.test(e.target.value) ? Number(e.target.value) : Number.NaN })}
          inputMode="numeric"
          aria-label={`${t('achats.editeur.quantite')}, ${nom}`}
          aria-invalid={!valide || undefined}
        />
        {!valide && <span className="sous-texte erreur">{t('achats.editeur.quantiteInvalide')}</span>}
      </td>
      <td>
        {upb > 1 ? (
          <select
            value={l.mode}
            onChange={(e) => onModifier({ mode: e.target.value as LigneBonSaisie['mode'] })}
            aria-label={`${t('achats.editeur.unite')}, ${nom}`}
          >
            <option value="BOITE">
              {t('achats.editeur.boite')} ({formatNombre(upb)} {uniteAuPluriel(l.produit.uniteBase, upb)})
            </option>
            <option value="UNITE">{l.produit.uniteBase}</option>
          </select>
        ) : (
          <span>{l.produit.uniteBase}</span>
        )}
      </td>
      <td className="muet">{equivalent}</td>
      <td className="fin">
        <Button taille="petite" variant="ghost" onClick={onRetirer} aria-label={t('achats.editeur.retirerLigne', { nom })}>
          {t('achats.editeur.retirer')}
        </Button>
      </td>
    </tr>
  )
}
