import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { texteOuNull } from '../../components/formulaire'
import Icone from '../../components/Icone'
import Modal from '../../components/Modal'
import Pagination from '../../components/Pagination'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDateHeure, formatMontant } from '../../format'
import { useCategories, useEmplacements } from '../parametres/api'
import { CLES_INVENTAIRES, creerInventaire, TON_STATUT, useInventaires, type InventaireResumeDto, type StatutInventaire } from './api'
import './inventaires.css'

const TAILLE = 20
const STATUTS: StatutInventaire[] = ['EN_COURS', 'SOUMIS', 'VALIDE', 'ANNULE']

/**
 * Inventaires. Chaque pharmacie compte son stock ; la centrale compte le sien et voit ceux de toutes les
 * pharmacies, ceux qui attendent sa validation en tête.
 */
export default function InventairesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const { aRole } = useAuth()
  const satellite = aRole('SATELLITE')
  const compteur = aRole('ADMIN', 'PHARMACIEN', 'PREPARATEUR', 'SATELLITE')
  const [emplacementId, setEmplacementId] = useState('')
  const [statut, setStatut] = useState<StatutInventaire | ''>('')
  const [page, setPage] = useState(0)
  const [nouveau, setNouveau] = useState(false)
  const filtre = {
    emplacementId: !satellite && emplacementId ? Number(emplacementId) : undefined,
    statut: statut || undefined,
  }
  const inventaires = useInventaires(filtre, page, TAILLE)
  const filtreActif = Boolean(emplacementId || statut)

  const colonnes = [
    { cle: 'numero', titre: t('inventaires.numero'), rendu: (i: InventaireResumeDto) => <span className="code">{i.numero}</span> },
    ...(satellite ? [] : [{ cle: 'emplacement', titre: t('inventaires.emplacement'), rendu: (i: InventaireResumeDto) => i.emplacement }]),
    {
      cle: 'perimetre',
      titre: t('inventaires.perimetre'),
      rendu: (i: InventaireResumeDto) => (
        <span>
          {i.categorie ?? t('inventaires.toutLeStock')} {i.aveugle && <Badge ton="info">{t('inventaires.aveugle')}</Badge>}
        </span>
      ),
    },
    {
      cle: 'ouvert',
      titre: t('inventaires.ouvertLe'),
      rendu: (i: InventaireResumeDto) => (
        <div className="cellule-produit">
          <span>{formatDateHeure(i.creeLe)}</span>
          <span>{i.creePar}</span>
        </div>
      ),
    },
    {
      cle: 'avancement',
      titre: t('inventaires.avancement'),
      rendu: (i: InventaireResumeDto) => <Avancement comptees={i.comptees} lignes={i.lignes} />,
    },
    {
      cle: 'ecarts',
      titre: t('inventaires.ecarts'),
      alignement: 'end' as const,
      rendu: (i: InventaireResumeDto) =>
        i.ecarts == null ? (
          <span className="muet">{t('inventaires.masque')}</span>
        ) : (
          <div className="cellule-produit fin">
            <span>{i.ecarts}</span>
            {i.ecarts > 0 && i.valeurEcart != null && <span className={i.valeurEcart < 0 ? 'ecart-negatif' : 'ecart-positif'}>{formatMontant(i.valeurEcart)}</span>}
          </div>
        ),
    },
    {
      cle: 'statut',
      titre: t('inventaires.statut'),
      rendu: (i: InventaireResumeDto) => (
        <div className="cellule-produit">
          <span>
            <Badge ton={TON_STATUT[i.statut]}>{t(`inventaires.statuts.${i.statut}`)}</Badge>
          </span>
          {i.statut === 'EN_COURS' && i.motifRenvoi && <span className="sous-texte alerte">{t('inventaires.renvoye')}</span>}
        </div>
      ),
    },
  ]

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('inventaires.titre')}</h1>
          <p>{t(satellite ? 'inventaires.intro' : 'inventaires.introCentral')}</p>
        </div>
        {compteur && (
          <div className="page-actions">
            <Button variant="primary" onClick={() => setNouveau(true)}>
              <Icone nom="plus" />
              {t('inventaires.nouveau')}
            </Button>
          </div>
        )}
      </div>

      <div className="barre-filtres">
        {!satellite && <FiltreEmplacement valeur={emplacementId} onChange={(v) => (setEmplacementId(v), setPage(0))} />}
        <Field label={t('inventaires.statut')}>
          <select value={statut} onChange={(e) => (setStatut(e.target.value as StatutInventaire | ''), setPage(0))}>
            <option value="">{t('inventaires.tous')}</option>
            {STATUTS.map((s) => (
              <option key={s} value={s}>
                {t(`inventaires.statuts.${s}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {inventaires.isPending && <p role="status">{t('commun.chargement')}</p>}
      {inventaires.isError && <p className="message-erreur">{message(inventaires.error)}</p>}
      {inventaires.data && (
        <>
          <DataTable
            colonnes={colonnes}
            lignes={inventaires.data.content}
            cleLigne={(i) => i.id}
            onLigne={(i) => navigate(`/inventaires/${i.id}`)}
            legende={t('inventaires.titre')}
            vide={
              <EmptyState
                titre={filtreActif ? t('inventaires.aucunResultat') : t('inventaires.vide')}
                texte={filtreActif ? undefined : t('inventaires.videTexte')}
              />
            }
          />
          <Pagination page={page} total={inventaires.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
      {nouveau && <NouvelInventaire onClose={() => setNouveau(false)} />}
    </>
  )
}

/** Barre d'avancement du comptage. */
export function Avancement({ comptees, lignes }: { comptees: number; lignes: number }) {
  const { t } = useTranslation()
  const pourcent = lignes === 0 ? 100 : Math.round((comptees * 100) / lignes)
  return (
    <div className="avancement">
      <progress max={Math.max(lignes, 1)} value={lignes === 0 ? 1 : comptees} aria-label={t('inventaires.avancementAria', { comptees, lignes })} />
      <span className="muet">
        {comptees} / {lignes} · {pourcent} %
      </span>
    </div>
  )
}

function FiltreEmplacement({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) {
  const { t } = useTranslation()
  const emplacements = useEmplacements()
  return (
    <Field label={t('inventaires.emplacement')}>
      <select value={valeur} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('inventaires.tous')}</option>
        {emplacements.data
          ?.filter((e) => e.type === 'CENTRAL' || e.type === 'SATELLITE')
          .map((e) => (
            <option key={e.id} value={e.id}>
              {e.nom}
            </option>
          ))}
      </select>
    </Field>
  )
}

/** Ouverture d'un inventaire : tout le stock ou une catégorie, à l'aveugle ou non. */
function NouvelInventaire({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const navigate = useNavigate()
  const categories = useCategories()
  const [categorieId, setCategorieId] = useState('')
  const [aveugle, setAveugle] = useState(false)
  const [note, setNote] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const ouvrir = async () => {
    setEnvoi(true)
    setErreur(null)
    try {
      const cree = await creerInventaire({ categorieId: categorieId ? Number(categorieId) : null, aveugle, note: texteOuNull(note) })
      await client.invalidateQueries({ queryKey: CLES_INVENTAIRES.tout })
      toast.succes(t('inventaires.nouvel.ouvert', { numero: cree.numero, count: cree.resume.lignes }))
      navigate(`/inventaires/${cree.id}`)
    } catch (e) {
      setErreur(message(e))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      titre={t('inventaires.nouvel.titre')}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button variant="primary" onClick={ouvrir} disabled={envoi}>
            {t('inventaires.nouvel.ouvrir')}
          </Button>
        </>
      }
    >
      <p className="sous-texte">{t('inventaires.nouvel.aide')}</p>
      <div className="formulaire">
        <Field label={t('inventaires.perimetre')} hint={t('inventaires.nouvel.perimetreAide')}>
          <select value={categorieId} onChange={(e) => setCategorieId(e.target.value)}>
            <option value="">{t('inventaires.toutLeStock')}</option>
            {categories.data
              ?.filter((c) => c.actif)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
          </select>
        </Field>
        <label className="case">
          <input type="checkbox" checked={aveugle} onChange={(e) => setAveugle(e.target.checked)} />
          <span>
            {t('inventaires.nouvel.aveugle')}
            <span className="sous-texte">{t('inventaires.nouvel.aveugleAide')}</span>
          </span>
        </label>
        <Field label={t('inventaires.note')}>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} />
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
