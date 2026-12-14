import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { texteOuNull } from '../../components/formulaire'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { quantiteLisible, uniteAuPluriel } from '../achats/quantites'
import {
  annulerDemande,
  chargerSuggestions,
  CLES_DEMANDES,
  creerDemande,
  envoyerDemande,
  modifierDemande,
  type DemandeDto,
  type ProduitDemandableDto,
} from './api'
import ChoixProduitDemande from './ChoixProduitDemande'
import StatutDemande from './StatutDemande'
import './demandes.css'

/** Une ligne en saisie ; {@code quantite} vaut NaN tant que le champ est vide ou incorrect. */
type LigneSaisie = {
  produitId: number
  code: string
  nom: string
  formeDosage: string | null
  uniteBase: string
  unitesParBoite: number
  stockCentral: number
  /** Connus seulement pour un produit choisi dans cette saisie (pas pour un brouillon rouvert). */
  stockPharmacie?: number | null
  seuilMin?: number | null
  quantite: number
}

const QUANTITE_MAX = 1_000_000
const quantiteValide = (l: LigneSaisie) => Number.isInteger(l.quantite) && l.quantite >= 1 && l.quantite <= QUANTITE_MAX

const depuisDemande = (d: DemandeDto): LigneSaisie[] =>
  d.lignes.map((l) => ({
    produitId: l.produitId,
    code: l.produitCode,
    nom: l.produitNom,
    formeDosage: l.formeDosage,
    uniteBase: l.uniteBase,
    unitesParBoite: l.unitesParBoite,
    stockCentral: l.stockCentral,
    quantite: l.quantiteDemandee,
  }))

/** Saisie d'une demande de la pharmacie satellite : nouvelle (sans {@code demande}) ou brouillon repris. */
export default function DemandeEditeur({ demande }: { demande?: DemandeDto }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const navigate = useNavigate()
  const [urgent, setUrgent] = useState(demande?.urgent ?? false)
  const [note, setNote] = useState(demande?.note ?? '')
  const [lignes, setLignes] = useState<LigneSaisie[]>(() => (demande ? depuisDemande(demande) : []))
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const [annulation, setAnnulation] = useState(false)
  const [suggestion, setSuggestion] = useState(false)
  // Champ quantité à rendre actif après un choix de produit (le compteur relance l'effet pour le même produit).
  const [focus, setFocus] = useState<{ produitId: number; n: number } | null>(null)
  const champs = useRef(new Map<number, HTMLInputElement>())
  const toutesValides = lignes.every(quantiteValide)
  const bloque = envoi || !toutesValides

  useEffect(() => {
    if (focus) champs.current.get(focus.produitId)?.focus()
  }, [focus])

  const versLigne = (p: ProduitDemandableDto, quantite: number): LigneSaisie => ({
    produitId: p.produitId,
    code: p.code,
    nom: p.nom,
    formeDosage: p.formeDosage,
    uniteBase: p.uniteBase,
    unitesParBoite: p.unitesParBoite,
    stockCentral: p.quantiteCentrale,
    stockPharmacie: p.quantitePharmacie,
    seuilMin: p.seuilMin,
    quantite,
  })

  function ajouter(p: ProduitDemandableDto) {
    if (!lignes.some((l) => l.produitId === p.produitId)) setLignes([...lignes, versLigne(p, Number.NaN)])
    setFocus((f) => ({ produitId: p.produitId, n: (f?.n ?? 0) + 1 }))
  }

  /** Ajoute les produits sous leur seuil avec la quantité suggérée ; les lignes déjà saisies restent telles quelles. */
  async function ajouterSuggestions() {
    setSuggestion(true)
    try {
      const suggeres = await chargerSuggestions()
      const nouveaux = suggeres.filter((p) => !lignes.some((l) => l.produitId === p.produitId))
      setLignes((actuelles) => [
        ...actuelles,
        ...nouveaux.map((p) => versLigne(p, p.quantiteSuggeree && p.quantiteSuggeree > 0 ? p.quantiteSuggeree : Number.NaN)),
      ])
      if (nouveaux.length === 0) toast.succes(t('demandes.editeur.aucuneSuggestion'))
      else toast.succes(t('demandes.editeur.suggestionsAjoutees', { count: nouveaux.length }))
    } catch (err) {
      toast.erreur(message(err))
    } finally {
      setSuggestion(false)
    }
  }

  const modifier = (produitId: number, quantite: number) =>
    setLignes(lignes.map((l) => (l.produitId === produitId ? { ...l, quantite } : l)))

  async function enregistrer(): Promise<DemandeDto | null> {
    if (bloque) return null
    setEnvoi(true)
    setErreur(null)
    const req = {
      urgent,
      note: texteOuNull(note),
      lignes: lignes.map((l) => ({ produitId: l.produitId, quantite: l.quantite })),
    }
    try {
      const enregistree = demande ? await modifierDemande(demande.id, req) : await creerDemande(req)
      client.setQueryData(CLES_DEMANDES.detail(enregistree.id), enregistree)
      await client.invalidateQueries({ queryKey: CLES_DEMANDES.tout })
      return enregistree
    } catch (err) {
      setErreur(err)
      setEnvoi(false)
      return null
    }
  }

  async function sauvegarder() {
    const enregistree = await enregistrer()
    if (!enregistree) return
    setEnvoi(false)
    toast.succes(t('demandes.editeur.enregistree'))
    if (!demande) navigate(`/demandes/${enregistree.id}`, { replace: true })
  }

  async function envoyer() {
    const enregistree = await enregistrer()
    if (!enregistree) return
    try {
      const envoyee = await envoyerDemande(enregistree.id)
      client.setQueryData(CLES_DEMANDES.detail(envoyee.id), envoyee)
      await client.invalidateQueries({ queryKey: CLES_DEMANDES.tout })
      toast.succes(t('demandes.editeur.envoyee', { numero: envoyee.numero }))
      navigate(`/demandes/${envoyee.id}`)
    } catch (err) {
      setEnvoi(false)
      if (demande) {
        setErreur(err)
      } else {
        // Le brouillon est enregistré : on le rouvre pour ne pas le créer une seconde fois.
        toast.erreur(message(err))
        navigate(`/demandes/${enregistree.id}`, { replace: true })
      }
    }
  }

  async function annuler() {
    if (!demande) return
    setEnvoi(true)
    try {
      client.setQueryData(CLES_DEMANDES.detail(demande.id), await annulerDemande(demande.id))
      await client.invalidateQueries({ queryKey: CLES_DEMANDES.tout })
      toast.succes(t('demandes.annulee', { numero: demande.numero }))
      navigate('/demandes')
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
            <Link to="/demandes">{t('demandes.titre')}</Link>
          </p>
          <h1>
            {demande ? (
              <>
                <span className="code">{demande.numero}</span> <StatutDemande statut={demande.statut} />
              </>
            ) : (
              t('demandes.editeur.titreNouvelle')
            )}
          </h1>
        </div>
      </div>

      <section className="panneau" aria-labelledby="demande-entete">
        <h2 id="demande-entete" className="panneau-titre">
          {t('demandes.editeur.entete')}
        </h2>
        <div className="demande-entete">
          <label className="case demande-urgent">
            <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
            <span>
              {t('demandes.urgent')}
              <span className="sous-texte">{t('demandes.editeur.urgentAide')}</span>
            </span>
          </label>
          <Field label={t('demandes.note')} hint={t('demandes.editeur.noteAide')} className="demande-note-champ">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </Field>
        </div>
      </section>

      <section className="panneau" aria-labelledby="demande-produits">
        <div className="demande-produits-entete">
          <h2 id="demande-produits">{t('demandes.editeur.produits')}</h2>
          {lignes.length > 0 && <span className="muet">{t('demandes.editeur.resume', { count: lignes.length })}</span>}
        </div>
        <div className="demande-ajout">
          <ChoixProduitDemande onChoisir={ajouter} />
          <div className="demande-suggestions">
            <Button onClick={ajouterSuggestions} disabled={suggestion || envoi}>
              {t('demandes.editeur.ajouterSousSeuil')}
            </Button>
            <span className="sous-texte">{t('demandes.editeur.ajouterSousSeuilAide')}</span>
          </div>
        </div>
        {lignes.length === 0 ? (
          <div className="table-vide">
            <EmptyState titre={t('demandes.editeur.vide')} texte={t('demandes.editeur.videTexte')} />
          </div>
        ) : (
          <div className="table-conteneur">
            <table className="table table-demande">
              <caption className="visually-hidden">{t('demandes.editeur.produits')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('demandes.produit')}</th>
                  <th scope="col">{t('demandes.editeur.quantite')}</th>
                  <th scope="col">{t('demandes.editeur.equivalent')}</th>
                  <th scope="col">{t('demandes.stockCentral')}</th>
                  <th scope="col">
                    <span className="visually-hidden">{t('commun.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => {
                  const valide = quantiteValide(l)
                  const lisible = (n: number) => quantiteLisible(t, n, l.unitesParBoite, l.uniteBase)
                  return (
                    <tr key={l.produitId}>
                      <td>
                        <div className="cellule-produit">
                          <strong>{l.nom}</strong>
                          <span>
                            <span className="code">{l.code}</span>
                            {l.formeDosage ? `, ${l.formeDosage}` : ''}
                          </span>
                          {l.stockPharmacie != null && (
                            <span className={l.seuilMin != null && l.stockPharmacie <= l.seuilMin ? 'sous-texte alerte' : 'sous-texte'}>
                              {l.seuilMin != null && l.seuilMin > 0
                                ? t('demandes.editeur.monStockSeuil', { quantite: lisible(l.stockPharmacie), seuil: lisible(l.seuilMin) })
                                : t('demandes.editeur.monStock', { quantite: lisible(l.stockPharmacie) })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className="demande-quantite">
                          <input
                            ref={(el) => {
                              if (el) champs.current.set(l.produitId, el)
                              else champs.current.delete(l.produitId)
                            }}
                            className="champ-quantite"
                            value={Number.isNaN(l.quantite) ? '' : String(l.quantite)}
                            onChange={(e) => modifier(l.produitId, /^\d+$/.test(e.target.value) ? Number(e.target.value) : Number.NaN)}
                            inputMode="numeric"
                            aria-label={`${t('demandes.editeur.quantite')}, ${l.nom}`}
                            aria-invalid={!valide || undefined}
                          />
                          <span className="muet">{uniteAuPluriel(l.uniteBase, valide ? l.quantite : 2)}</span>
                        </span>
                        {!valide && <span className="sous-texte erreur">{t('demandes.editeur.quantiteRequise')}</span>}
                      </td>
                      <td>{valide && l.unitesParBoite > 1 && l.quantite >= l.unitesParBoite ? lisible(l.quantite) : ''}</td>
                      <td>
                        {lisible(l.stockCentral)}
                        {valide && l.quantite > l.stockCentral && (
                          <span className="sous-texte alerte">{t('demandes.editeur.auDelaDuStock')}</span>
                        )}
                      </td>
                      <td className="fin">
                        <Button
                          taille="petite"
                          variant="ghost"
                          onClick={() => setLignes(lignes.filter((x) => x.produitId !== l.produitId))}
                          aria-label={t('demandes.editeur.retirerLigne', { nom: l.nom })}
                        >
                          {t('demandes.editeur.retirer')}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {erreur !== null && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}

      <div className="demande-actions">
        {demande && (
          <Button variant="ghost" onClick={() => setAnnulation(true)} disabled={envoi}>
            {t('demandes.annuler')}
          </Button>
        )}
        <div className="demande-actions-fin">
          <Button onClick={sauvegarder} disabled={bloque}>
            {t('demandes.editeur.enregistrer')}
          </Button>
          <Button
            variant="primary"
            onClick={envoyer}
            disabled={bloque || lignes.length === 0}
            title={lignes.length === 0 ? t('demandes.editeur.sansLigne') : undefined}
          >
            {t('demandes.editeur.envoyer')}
          </Button>
        </div>
      </div>

      {demande && (
        <ConfirmDialog
          open={annulation}
          titre={t('demandes.annulerTitre')}
          message={t('demandes.annulerMessage', { numero: demande.numero })}
          libelleConfirmer={t('demandes.annuler')}
          danger
          enCours={envoi}
          onConfirmer={annuler}
          onAnnuler={() => setAnnulation(false)}
        />
      )}
    </>
  )
}
