import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Icone from '../../components/Icone'
import NomModal from '../../components/NomModal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { CLES, creerCategorie, modifierCategorie, useCategories, type CategorieDto } from './api'
import './parametres.css'

export default function CategoriesPage() {
  const { t } = useTranslation()
  const categories = useCategories()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [fenetre, setFenetre] = useState<{ categorie?: CategorieDto } | null>(null)

  async function apres(action: Promise<unknown>, succes: string) {
    await action
    await client.invalidateQueries({ queryKey: CLES.categories })
    toast.succes(succes)
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('categories.titre')}</h1>
          <p>{t('categories.intro')}</p>
        </div>
        <Button variant="primary" onClick={() => setFenetre({})}>
          <Icone nom="plus" />
          {t('categories.ajouter')}
        </Button>
      </div>
      {categories.isError && <p className="message-erreur">{message(categories.error)}</p>}
      {categories.data && (
        <DataTable<CategorieDto>
          legende={t('categories.titre')}
          lignes={categories.data}
          cleLigne={(c) => c.id}
          vide={<EmptyState titre={t('categories.vide')} />}
          colonnes={[
            { cle: 'nom', titre: t('categories.nom') },
            {
              cle: 'actif',
              titre: t('commun.statut'),
              rendu: (c) => (c.actif ? <Badge ton="succes">{t('commun.actif')}</Badge> : <Badge>{t('commun.inactif')}</Badge>),
            },
            {
              cle: 'actions',
              titre: <span className="visually-hidden">{t('commun.actions')}</span>,
              alignement: 'end',
              rendu: (c) => (
                <Button taille="petite" variant="ghost" onClick={() => setFenetre({ categorie: c })}>
                  {t('commun.modifier')}
                </Button>
              ),
            },
          ]}
        />
      )}
      {fenetre && (
        <NomModal
          titre={fenetre.categorie ? t('categories.modifier') : t('categories.nouvelle')}
          libelleNom={t('categories.nom')}
          libelleBouton={fenetre.categorie ? t('commun.enregistrer') : t('categories.ajouter')}
          initial={fenetre.categorie}
          onEnregistrer={(v) =>
            fenetre.categorie
              ? apres(modifierCategorie(fenetre.categorie.id, v), t('commun.enregistre'))
              : apres(creerCategorie(v.nom), t('categories.ajoutee', { nom: v.nom }))
          }
          onClose={() => setFenetre(null)}
        />
      )}
    </>
  )
}
