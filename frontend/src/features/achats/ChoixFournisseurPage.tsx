import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { apiBlob } from '../../api/client'
import { ouvrirPdf } from '../../api/pdf'
import { useAuth } from '../../auth/AuthContext'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { useFournisseurs } from '../fournisseurs/api'
import {
  CLES_BONS,
  choisirFournisseurBon,
  envoyerBon,
  urlPdfBon,
  useBon,
  useSuggestion,
  type BonDto,
  type SuggestionDto,
} from './api'
import TableSuggestion from './TableSuggestion'
import './achats.css'

type Choix = { fournisseurId: number; nom: string; sansPrix: number }

/** Choix du fournisseur d'un brouillon : comparaison des prix connus, aperçu du bon, puis envoi et impression. */
export default function ChoixFournisseurPage() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const bon = useBon(id)
  const brouillon = bon.data?.statut === 'BROUILLON' && aRole('PHARMACIEN')
  const suggestion = useSuggestion(id, brouillon)

  if (bon.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (bon.isError)
    return (
      <div className="formulaire">
        <p className="message-erreur">{message(bon.error)}</p>
        <Link to="/achats">{t('achats.retourListe')}</Link>
      </div>
    )
  if (!brouillon) return <Navigate to={`/achats/${id}`} replace />
  return <Choisir bon={bon.data} suggestion={suggestion.data} erreurSuggestion={suggestion.error} />
}

type ChoisirProps = { bon: BonDto; suggestion?: SuggestionDto; erreurSuggestion: unknown }

function Choisir({ bon, suggestion, erreurSuggestion }: ChoisirProps) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const navigate = useNavigate()
  const fournisseurs = useFournisseurs()
  const [choix, setChoix] = useState<Choix | null>(null)
  const [autre, setAutre] = useState('')
  const [enCours, setEnCours] = useState(false)
  const actifs = (fournisseurs.data ?? []).filter((f) => f.actif)

  async function choisir(fournisseurId: number) {
    setEnCours(true)
    try {
      const modifie = await choisirFournisseurBon(bon.id, fournisseurId)
      client.setQueryData(CLES_BONS.detail(bon.id), modifie)
      const suggere = suggestion?.fournisseurs.find((f) => f.fournisseurId === fournisseurId)
      setChoix({
        fournisseurId,
        nom: modifie.fournisseurNom ?? suggere?.nom ?? '',
        // Absent d'une comparaison chargée : aucun prix connu. Sans comparaison (erreur, chargement) : on ne sait pas.
        sansPrix: suggere ? suggere.lignesSansPrix : suggestion ? bon.lignes.length : 0,
      })
    } catch (err) {
      toast.erreur(message(err))
    } finally {
      setEnCours(false)
    }
  }

  async function valider() {
    if (!choix) return
    setEnCours(true)
    try {
      await ouvrirPdf(async () => {
        await envoyerBon(bon.id)
        return apiBlob(urlPdfBon(bon.id))
      }, `${bon.numero}.pdf`)
      await client.invalidateQueries({ queryKey: CLES_BONS.tous })
      toast.succes(t('achats.choix.envoye', { numero: bon.numero, nom: choix.nom }))
      navigate(`/achats/${bon.id}`, { replace: true })
    } catch (err) {
      toast.erreur(message(err))
      setEnCours(false)
    }
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/achats">{t('achats.titre')}</Link> / <Link to={`/achats/${bon.id}`}>{bon.numero}</Link>
          </p>
          <h1>{t('achats.choix.titre')}</h1>
          <p>{t('achats.choix.sousTitre', { numero: bon.numero, count: bon.lignes.length })}</p>
        </div>
      </div>

      {choix ? (
        <Apercu bon={bon} choix={choix} enCours={enCours} onValider={valider} onChanger={() => setChoix(null)} />
      ) : (
        <>
          <section className="panneau" aria-labelledby="choix-comparaison">
            <h2 id="choix-comparaison" className="panneau-titre">
              {t('achats.choix.comparaison')}
            </h2>
            <p className="choix-intro">{t('achats.choix.intro')}</p>
            {erreurSuggestion ? (
              <p className="message-erreur" role="alert">
                {message(erreurSuggestion)}
              </p>
            ) : !suggestion ? (
              <p role="status">{t('commun.chargement')}</p>
            ) : suggestion.fournisseurs.length === 0 ? (
              <div className="table-vide">
                <EmptyState titre={t('achats.choix.vide')} texte={t('achats.choix.videTexte')} />
              </div>
            ) : (
              <TableSuggestion suggestion={suggestion} lignes={bon.lignes} enCours={enCours} onChoisir={choisir} />
            )}
          </section>

          <section className="panneau" aria-labelledby="choix-autre">
            <h2 id="choix-autre" className="panneau-titre">
              {t('achats.choix.autreTitre')}
            </h2>
            <form
              className="choix-autre"
              onSubmit={(e) => {
                e.preventDefault()
                if (autre) choisir(Number(autre))
              }}
            >
              <Field label={t('achats.choix.autre')} hint={t('achats.choix.autreAide')}>
                <select value={autre} onChange={(e) => setAutre(e.target.value)}>
                  <option value="">{t('achats.choix.selectionner')}</option>
                  {actifs.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nom}
                    </option>
                  ))}
                </select>
              </Field>
              <Button type="submit" disabled={!autre || enCours}>
                {t('achats.choix.choisir')}
              </Button>
            </form>
          </section>
        </>
      )}
    </>
  )
}

type ApercuProps = { bon: BonDto; choix: Choix; enCours: boolean; onValider: () => void; onChanger: () => void }

/** Le PDF tel qu'il sera imprimé (filigrane « aperçu » tant que le bon n'est pas envoyé). */
function Apercu({ bon, choix, enCours, onValider, onChanger }: ApercuProps) {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const [url, setUrl] = useState<string | null>(null)
  const [erreur, setErreur] = useState<unknown>(null)

  useEffect(() => {
    let annule = false
    let adresse: string | null = null
    apiBlob(urlPdfBon(bon.id))
      .then((pdf) => {
        if (annule) return
        adresse = URL.createObjectURL(pdf)
        setUrl(adresse)
      })
      .catch((e) => {
        if (!annule) setErreur(e)
      })
    return () => {
      annule = true
      if (adresse) URL.revokeObjectURL(adresse)
    }
  }, [bon.id, choix.fournisseurId])

  return (
    <section className="panneau" aria-labelledby="choix-apercu">
      <div className="apercu-entete">
        <div>
          <h2 id="choix-apercu">{t('achats.choix.apercuTitre')}</h2>
          <p className="muet">{t('achats.choix.fournisseurChoisi', { nom: choix.nom })}</p>
        </div>
        <div className="apercu-actions">
          <Button variant="ghost" onClick={onChanger} disabled={enCours}>
            {t('achats.choix.changer')}
          </Button>
          <Button variant="primary" onClick={onValider} disabled={enCours}>
            {t('achats.choix.valider')}
          </Button>
        </div>
      </div>
      {choix.sansPrix > 0 && (
        <p className="alerte-bandeau" role="alert">
          {t('achats.choix.sansPrix', { count: choix.sansPrix })}
        </p>
      )}
      {erreur !== null ? (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      ) : url ? (
        <iframe className="apercu-pdf" title={t('achats.choix.apercu')} src={url} />
      ) : (
        <p role="status" className="apercu-chargement">
          {t('achats.choix.chargementApercu')}
        </p>
      )}
    </section>
  )
}
