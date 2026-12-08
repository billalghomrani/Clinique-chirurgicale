import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import Icone from '../../components/Icone'
import NomModal from '../../components/NomModal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import {
  CLES,
  creerService,
  creerUnite,
  modifierService,
  modifierUnite,
  useServices,
  type ServiceDto,
  type UniteDto,
} from './api'
import './parametres.css'

type Fenetre =
  | { type: 'service' }
  | { type: 'modifierService'; service: ServiceDto }
  | { type: 'unite'; service: ServiceDto }
  | { type: 'modifierUnite'; unite: UniteDto }

export default function ServicesPage() {
  const { t } = useTranslation()
  const services = useServices()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [fenetre, setFenetre] = useState<Fenetre | null>(null)

  const recharger = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: CLES.services }),
      client.invalidateQueries({ queryKey: CLES.emplacements }),
    ])

  async function apres(action: Promise<unknown>, succes: string) {
    await action
    await recharger()
    toast.succes(succes)
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('services.titre')}</h1>
          <p>{t('services.intro')}</p>
        </div>
        <Button variant="primary" onClick={() => setFenetre({ type: 'service' })}>
          <Icone nom="plus" />
          {t('services.ajouterService')}
        </Button>
      </div>

      {services.isPending && <p className="muet">{t('commun.chargement')}</p>}
      {services.isError && <p className="message-erreur">{message(services.error)}</p>}
      {services.data?.length === 0 && (
        <div className="panneau">
          <EmptyState titre={t('services.vide')} texte={t('services.videTexte')} />
        </div>
      )}

      {services.data?.map((s) => (
        <section key={s.id} className="panneau service" aria-labelledby={`service-${s.id}`}>
          <header className="service-entete">
            <div className="service-nom">
              <h2 id={`service-${s.id}`}>{s.nom}</h2>
              {!s.actif && <Badge>{t('commun.inactif')}</Badge>}
            </div>
            <div className="page-actions">
              <Button taille="petite" onClick={() => setFenetre({ type: 'modifierService', service: s })}>
                {t('commun.modifier')}
              </Button>
              <Button taille="petite" onClick={() => setFenetre({ type: 'unite', service: s })}>
                <Icone nom="plus" />
                {t('services.ajouterBloc')}
              </Button>
            </div>
          </header>
          {s.unites.length === 0 ? (
            <p className="muet">{t('services.aucunBloc')}</p>
          ) : (
            <ul className="unites">
              {s.unites.map((u) => (
                <li key={u.id} className="unite">
                  <span className="unite-nom">{u.nom}</span>
                  {!u.actif && <Badge>{t('commun.inactif')}</Badge>}
                  <Button taille="petite" variant="ghost" onClick={() => setFenetre({ type: 'modifierUnite', unite: u })}>
                    {t('commun.modifier')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {fenetre?.type === 'service' && (
        <NomModal
          titre={t('services.nouveauService')}
          libelleNom={t('services.nomService')}
          libelleBouton={t('services.ajouterService')}
          onEnregistrer={({ nom }) => apres(creerService(nom), t('services.serviceAjoute', { nom }))}
          onClose={() => setFenetre(null)}
        />
      )}
      {fenetre?.type === 'modifierService' && (
        <NomModal
          titre={t('services.modifierService')}
          libelleNom={t('services.nomService')}
          libelleBouton={t('commun.enregistrer')}
          initial={fenetre.service}
          onEnregistrer={(v) => apres(modifierService(fenetre.service.id, v), t('commun.enregistre'))}
          onClose={() => setFenetre(null)}
        />
      )}
      {fenetre?.type === 'unite' && (
        <NomModal
          titre={t('services.nouveauBloc', { service: fenetre.service.nom })}
          libelleNom={t('services.nomBloc')}
          libelleBouton={t('services.ajouterLeBloc')}
          onEnregistrer={({ nom }) => apres(creerUnite(fenetre.service.id, nom), t('services.blocAjoute', { nom }))}
          onClose={() => setFenetre(null)}
        />
      )}
      {fenetre?.type === 'modifierUnite' && (
        <NomModal
          titre={t('services.modifierBloc')}
          libelleNom={t('services.nomBloc')}
          libelleBouton={t('commun.enregistrer')}
          initial={fenetre.unite}
          onEnregistrer={(v) => apres(modifierUnite(fenetre.unite.id, v), t('commun.enregistre'))}
          onClose={() => setFenetre(null)}
        />
      )}
    </>
  )
}
