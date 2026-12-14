import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import Modal from '../../components/Modal'
import Pagination from '../../components/Pagination'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatNombre } from '../../format'
import {
  CLE_PARAMETRES_ALERTE,
  CLES_SEUILS,
  modifierParametresAlerte,
  modifierSeuil,
  retablirSeuil,
  useParametresAlerte,
  useSeuils,
  type EtatSeuil,
  type ParametresAlerteDto,
  type SeuilDto,
} from '../alertes/api'
import { useCategories, useEmplacements } from './api'
import '../sorties/sorties.css'
import './parametres.css'

const TAILLE = 50
const ETATS: EtatSeuil[] = ['RUPTURE', 'FAIBLE', 'OK', 'SANS_SEUIL']
const TON_ETAT = { RUPTURE: 'danger', FAIBLE: 'alerte', OK: 'succes', SANS_SEUIL: 'neutre' } as const

/**
 * Seuils d'alerte par pharmacie (cahier des charges §10) : minimum qui déclenche l'alerte et maximum visé lors
 * du réapprovisionnement. La centrale reprend par défaut le seuil de la fiche produit ; une pharmacie satellite
 * n'a de seuil que s'il est saisi ici.
 */
export default function SeuilsPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const { aRole } = useAuth()
  const emplacements = useEmplacements()
  const categories = useCategories()
  const pharmacies = (emplacements.data ?? []).filter((e) => e.actif && (e.type === 'CENTRAL' || e.type === 'SATELLITE'))
  const centrale = pharmacies.find((e) => e.type === 'CENTRAL')
  const [choix, setChoix] = useState('')
  const emplacementId = choix ? Number(choix) : centrale?.id
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim())
  const [categorieId, setCategorieId] = useState('')
  const [etat, setEtat] = useState<EtatSeuil | ''>('')
  const [page, setPage] = useState(0)
  const [edition, setEdition] = useState<SeuilDto | null>(null)
  const seuils = useSeuils(
    { emplacementId, q: q || undefined, categorieId: categorieId ? Number(categorieId) : undefined, etat: etat || undefined },
    page,
    TAILLE,
  )
  const centraleChoisie = emplacementId === centrale?.id

  const colonnes = [
    {
      cle: 'produit',
      titre: t('seuils.produit'),
      rendu: (s: SeuilDto) => (
        <div className="cellule-produit">
          <strong>{s.produitNom}</strong>
          <span>
            <span className="code">{s.produitCode}</span>
            {s.categorie ? ` · ${s.categorie}` : ''}
          </span>
        </div>
      ),
    },
    { cle: 'disponible', titre: t('seuils.disponible'), alignement: 'end' as const, rendu: (s: SeuilDto) => `${formatNombre(s.disponible)} ${s.uniteBase}` },
    { cle: 'conso', titre: t('seuils.conso'), alignement: 'end' as const, rendu: (s: SeuilDto) => formatNombre(s.consommation30j) },
    {
      cle: 'min',
      titre: t('seuils.min'),
      alignement: 'end' as const,
      rendu: (s: SeuilDto) => (
        <span>
          {s.seuilMin > 0 ? formatNombre(s.seuilMin) : '—'}
          {!s.personnalise && s.seuilMin > 0 && <span className="sous-texte">{t('seuils.deLaFiche')}</span>}
        </span>
      ),
    },
    { cle: 'max', titre: t('seuils.max'), alignement: 'end' as const, rendu: (s: SeuilDto) => (s.seuilMax == null ? '—' : formatNombre(s.seuilMax)) },
    { cle: 'etat', titre: t('seuils.etat'), rendu: (s: SeuilDto) => <Badge ton={TON_ETAT[s.etat]}>{t(`seuils.etats.${s.etat}`)}</Badge> },
    {
      cle: 'suggestion',
      titre: t('seuils.suggestion'),
      alignement: 'end' as const,
      rendu: (s: SeuilDto) => (s.quantiteSuggeree > 0 ? <strong>{formatNombre(s.quantiteSuggeree)}</strong> : '—'),
    },
    {
      cle: 'actions',
      titre: <span className="visually-hidden">{t('commun.actions')}</span>,
      alignement: 'end' as const,
      rendu: (s: SeuilDto) => (
        <Button taille="petite" onClick={() => setEdition(s)} aria-label={t('seuils.modifierDe', { nom: s.produitNom })}>
          {t('commun.modifier')}
        </Button>
      ),
    },
  ]

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('seuils.titre')}</h1>
          <p>{t('seuils.intro')}</p>
        </div>
      </div>

      <div className="barre-filtres">
        <Field label={t('seuils.pharmacie')}>
          <select
            value={choix || (centrale ? String(centrale.id) : '')}
            onChange={(e) => {
              setChoix(e.target.value)
              setPage(0)
            }}
          >
            {pharmacies.map((e) => (
              <option key={e.id} value={e.id}>
                {e.type === 'CENTRAL' ? `${e.nom} (${t('tableau.centrale')})` : e.nom}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('commun.rechercher')}>
          <input
            type="search"
            value={recherche}
            onChange={(e) => {
              setRecherche(e.target.value)
              setPage(0)
            }}
            placeholder={t('stock.rechercheAide')}
          />
        </Field>
        <Field label={t('produits.categorie')}>
          <select
            value={categorieId}
            onChange={(e) => {
              setCategorieId(e.target.value)
              setPage(0)
            }}
          >
            <option value="">{t('produits.toutesCategories')}</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('seuils.etat')}>
          <select
            value={etat}
            onChange={(e) => {
              setEtat(e.target.value as EtatSeuil | '')
              setPage(0)
            }}
          >
            <option value="">{t('commun.tous')}</option>
            {ETATS.map((x) => (
              <option key={x} value={x}>
                {t(`seuils.etats.${x}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p className="sous-texte seuils-aide">{centraleChoisie ? t('seuils.aideCentrale') : t('seuils.aideSatellite')}</p>

      {seuils.isPending && <p role="status">{t('commun.chargement')}</p>}
      {seuils.isError && <p className="message-erreur">{message(seuils.error)}</p>}
      {seuils.data && (
        <>
          <DataTable
            legende={t('seuils.titre')}
            colonnes={colonnes}
            lignes={seuils.data.content}
            cleLigne={(s) => s.produitId}
            vide={<EmptyState titre={t('seuils.vide')} />}
          />
          <Pagination page={page} total={seuils.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}

      {edition && <FenetreSeuil seuil={edition} centrale={centraleChoisie} onFermer={() => setEdition(null)} />}

      <DelaisAlertes modifiable={aRole('ADMIN')} />
    </>
  )
}

function FenetreSeuil({ seuil, centrale, onFermer }: { seuil: SeuilDto; centrale: boolean; onFermer: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [min, setMin] = useState(String(seuil.seuilMin))
  const [max, setMax] = useState(seuil.seuilMax == null ? '' : String(seuil.seuilMax))
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const minValide = /^\d+$/.test(min)
  const maxValide = max === '' || (/^\d+$/.test(max) && Number(max) >= 1)
  const coherent = !minValide || !maxValide || max === '' || Number(max) >= Number(min)
  const valide = minValide && maxValide && coherent

  async function executer(action: () => Promise<unknown>, succes: string) {
    setEnvoi(true)
    setErreur(null)
    try {
      await action()
      await client.invalidateQueries({ queryKey: CLES_SEUILS.tout })
      await client.invalidateQueries({ queryKey: ['tableau-de-bord'] })
      toast.succes(succes)
      onFermer()
    } catch (err) {
      setErreur(err)
      setEnvoi(false)
    }
  }

  function soumettre(e: FormEvent) {
    e.preventDefault()
    if (!valide) return
    void executer(
      () => modifierSeuil(seuil.emplacementId, seuil.produitId, { seuilMin: Number(min), seuilMax: max === '' ? null : Number(max) }),
      t('seuils.enregistre', { nom: seuil.produitNom }),
    )
  }

  return (
    <Modal
      open
      titre={t('seuils.fenetre', { nom: seuil.produitNom })}
      onClose={onFermer}
      pied={
        <>
          {seuil.personnalise && (
            <Button
              variant="ghost"
              disabled={envoi}
              onClick={() => executer(() => retablirSeuil(seuil.emplacementId, seuil.produitId), t('seuils.retabli', { nom: seuil.produitNom }))}
            >
              {centrale ? t('seuils.retablirFiche') : t('seuils.supprimer')}
            </Button>
          )}
          <Button onClick={onFermer} disabled={envoi}>
            {t('commun.annuler')}
          </Button>
          <Button variant="primary" type="submit" form="form-seuil" disabled={envoi || !valide}>
            {t('commun.enregistrer')}
          </Button>
        </>
      }
    >
      <form id="form-seuil" className="formulaire" onSubmit={soumettre}>
        <p className="sous-texte">
          {t('seuils.contexte', { disponible: formatNombre(seuil.disponible), conso: formatNombre(seuil.consommation30j), unite: seuil.uniteBase })}
        </p>
        <Field label={t('seuils.min')} hint={t('seuils.minAide')} error={minValide ? null : t('seuils.nombreRequis')} requis>
          <input value={min} onChange={(e) => setMin(e.target.value)} inputMode="numeric" />
        </Field>
        <Field
          label={t('seuils.max')}
          hint={t('seuils.maxAide')}
          error={!maxValide ? t('seuils.nombreRequis') : !coherent ? t('erreurs.SEUIL_MAX_INVALIDE') : null}
        >
          <input value={max} onChange={(e) => setMax(e.target.value)} inputMode="numeric" />
        </Field>
        {erreur !== null && (
          <p className="message-erreur" role="alert">
            {message(erreur)}
          </p>
        )}
      </form>
    </Modal>
  )
}

const CHAMPS_DELAIS: { cle: keyof ParametresAlerteDto; max: number }[] = [
  { cle: 'peremptionJours', max: 730 },
  { cle: 'transfertJours', max: 60 },
  { cle: 'ecartInventaireJours', max: 365 },
  { cle: 'couvertureJours', max: 120 },
]

/** Délais qui déclenchent les alertes ; seul l'administrateur les modifie. */
function DelaisAlertes({ modifiable }: { modifiable: boolean }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const parametres = useParametresAlerte()
  const [saisie, setSaisie] = useState<Record<string, string> | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const valeurs = saisie ?? Object.fromEntries(CHAMPS_DELAIS.map((c) => [c.cle, String(parametres.data?.[c.cle] ?? '')]))
  const erreurs = Object.fromEntries(
    CHAMPS_DELAIS.map((c) => {
      const v = valeurs[c.cle]
      const ok = /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= c.max
      return [c.cle, ok ? null : t('seuils.delais.entre', { max: c.max })]
    }),
  )
  const valide = Object.values(erreurs).every((e) => e === null)

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    if (!valide || !saisie) return
    setEnvoi(true)
    try {
      const nouveaux = await modifierParametresAlerte(
        Object.fromEntries(CHAMPS_DELAIS.map((c) => [c.cle, Number(valeurs[c.cle])])) as ParametresAlerteDto,
      )
      client.setQueryData(CLE_PARAMETRES_ALERTE, nouveaux)
      await client.invalidateQueries({ queryKey: ['alertes'] })
      await client.invalidateQueries({ queryKey: ['tableau-de-bord'] })
      setSaisie(null)
      toast.succes(t('commun.enregistre'))
    } catch (err) {
      toast.erreur(message(err))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <section className="panneau seuils-delais" aria-labelledby="delais-titre">
      <h2 id="delais-titre" className="panneau-titre">
        {t('seuils.delais.titre')}
      </h2>
      {parametres.isError ? (
        <p className="message-erreur">{message(parametres.error)}</p>
      ) : !parametres.data ? (
        <p className="muet">{t('commun.chargement')}</p>
      ) : (
        <form className="formulaire" onSubmit={soumettre}>
          <div className="seuils-delais-champs">
            {CHAMPS_DELAIS.map((c) => (
              <Field key={c.cle} label={t(`seuils.delais.${c.cle}`)} hint={t(`seuils.delais.${c.cle}Aide`)} error={saisie ? erreurs[c.cle] : null}>
                <input
                  value={valeurs[c.cle]}
                  onChange={(e) => setSaisie({ ...valeurs, [c.cle]: e.target.value })}
                  inputMode="numeric"
                  disabled={!modifiable}
                />
              </Field>
            ))}
          </div>
          {modifiable ? (
            <div className="page-actions">
              <Button variant="primary" type="submit" disabled={envoi || !saisie || !valide}>
                {t('commun.enregistrer')}
              </Button>
              {saisie && (
                <Button onClick={() => setSaisie(null)} disabled={envoi}>
                  {t('commun.annuler')}
                </Button>
              )}
            </div>
          ) : (
            <p className="sous-texte">{t('seuils.delais.adminSeulement')}</p>
          )}
        </form>
      )}
    </section>
  )
}
