import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import Icone from '../../components/Icone'
import { useErrorMessage } from '../../components/useErrorMessage'
import { useFournisseurs, type FournisseurDto } from './api'
import FournisseurForm from './FournisseurForm'

export default function FournisseursPage() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const message = useErrorMessage()
  const navigate = useNavigate()
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim())
  const fournisseurs = useFournisseurs(q)
  const [creation, setCreation] = useState(false)
  const peutModifier = aRole('PHARMACIEN')

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('fournisseurs.titre')}</h1>
          <p>{t('fournisseurs.intro')}</p>
        </div>
        {peutModifier && (
          <Button variant="primary" onClick={() => setCreation(true)}>
            <Icone nom="plus" />
            {t('fournisseurs.nouveau')}
          </Button>
        )}
      </div>
      <div className="barre-filtres">
        <Field label={t('commun.rechercher')}>
          <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={t('fournisseurs.rechercheAide')} />
        </Field>
      </div>
      {fournisseurs.isError && <p className="message-erreur">{message(fournisseurs.error)}</p>}
      {fournisseurs.data && (
        <DataTable<FournisseurDto>
          legende={t('fournisseurs.titre')}
          lignes={fournisseurs.data}
          cleLigne={(f) => f.id}
          onLigne={(f) => navigate(`/fournisseurs/${f.id}`)}
          vide={
            <EmptyState
              titre={q ? t('fournisseurs.aucunResultat', { q }) : t('fournisseurs.vide')}
              texte={q ? undefined : t('fournisseurs.videTexte')}
            />
          }
          colonnes={[
            { cle: 'nom', titre: t('fournisseurs.nom'), rendu: (f) => <strong>{f.nom}</strong> },
            { cle: 'telephone', titre: t('fournisseurs.telephone'), rendu: (f) => f.telephone ?? '' },
            { cle: 'adresse', titre: t('fournisseurs.adresse'), rendu: (f) => f.adresse ?? '' },
            {
              cle: 'delai',
              titre: t('fournisseurs.delaiCourt'),
              rendu: (f) => (f.delaiHabituelJours === null ? '' : t('fournisseurs.jours', { count: f.delaiHabituelJours })),
            },
            {
              cle: 'actif',
              titre: t('commun.statut'),
              rendu: (f) => (f.actif ? <Badge ton="succes">{t('commun.actif')}</Badge> : <Badge>{t('commun.inactif')}</Badge>),
            },
          ]}
        />
      )}
      {creation && (
        <FournisseurForm onClose={() => setCreation(false)} onEnregistre={(f) => navigate(`/fournisseurs/${f.id}`)} />
      )}
    </>
  )
}
