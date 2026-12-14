import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { texteOuNull, useDebounce } from '../../components/formulaire'
import Icone from '../../components/Icone'
import Modal from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import {
  CATEGORIES_PERSONNEL,
  CLES_SORTIES,
  creerPersonnel,
  modifierPersonnel,
  usePersonnel,
  type CategoriePersonnel,
  type PersonnelDto,
} from '../sorties/api'
import { useServices } from './api'
import '../sorties/sorties.css'
import './parametres.css'

/** Liste du personnel (sans compte) à qui les pharmacies remettent des produits. */
export default function PersonnelPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim())
  const [categorie, setCategorie] = useState<CategoriePersonnel | ''>('')
  const [inactifs, setInactifs] = useState(false)
  const [fenetre, setFenetre] = useState<{ personne?: PersonnelDto } | null>(null)
  const personnel = usePersonnel({ q: q || undefined, categorie: categorie || undefined, actifsSeulement: !inactifs })
  const filtre = Boolean(q || categorie)

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('personnel.titre')}</h1>
          <p>{t('personnel.intro')}</p>
        </div>
        <Button variant="primary" onClick={() => setFenetre({})}>
          <Icone nom="plus" />
          {t('personnel.ajouter')}
        </Button>
      </div>

      <div className="barre-filtres">
        <Field label={t('personnel.recherche')} hint={t('personnel.rechercheAide')} className="filtre-recherche">
          <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        </Field>
        <Field label={t('personnel.categorie')}>
          <select value={categorie} onChange={(e) => setCategorie(e.target.value as CategoriePersonnel | '')}>
            <option value="">{t('personnel.toutes')}</option>
            {CATEGORIES_PERSONNEL.map((c) => (
              <option key={c} value={c}>
                {t(`sorties.type.${c}`)}
              </option>
            ))}
          </select>
        </Field>
        <label className="case">
          <input type="checkbox" checked={inactifs} onChange={(e) => setInactifs(e.target.checked)} />
          <span>{t('personnel.afficherInactifs')}</span>
        </label>
      </div>

      {personnel.isPending && <p role="status">{t('commun.chargement')}</p>}
      {personnel.isError && <p className="message-erreur">{message(personnel.error)}</p>}
      {personnel.data && (
        <DataTable
          colonnes={[
            {
              cle: 'nom',
              titre: t('personnel.nom'),
              rendu: (p) => (
                <>
                  <strong>{p.nomComplet}</strong> {!p.actif && <Badge>{t('commun.inactif')}</Badge>}
                </>
              ),
            },
            { cle: 'categorie', titre: t('personnel.categorie'), rendu: (p) => t(`sorties.type.${p.categorie}`) },
            { cle: 'service', titre: t('personnel.service'), rendu: (p) => p.serviceNom ?? '' },
            { cle: 'numero', titre: t('personnel.numeroPraticien'), rendu: (p) => p.numeroPraticien ?? '' },
            {
              cle: 'actions',
              titre: <span className="visually-hidden">{t('commun.actions')}</span>,
              alignement: 'end',
              rendu: (p) => (
                <Button taille="petite" variant="ghost" onClick={() => setFenetre({ personne: p })} aria-label={`${t('commun.modifier')} ${p.nomComplet}`}>
                  {t('commun.modifier')}
                </Button>
              ),
            },
          ]}
          lignes={personnel.data}
          cleLigne={(p) => p.id}
          legende={t('personnel.titre')}
          vide={
            <EmptyState
              titre={filtre ? t('personnel.aucunResultat') : t('personnel.vide')}
              texte={filtre ? undefined : t('personnel.videTexte')}
            />
          }
        />
      )}

      {fenetre && <PersonneModal personne={fenetre.personne} onClose={() => setFenetre(null)} />}
    </>
  )
}

function PersonneModal({ personne, onClose }: { personne?: PersonnelDto; onClose: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const services = useServices()
  const [nom, setNom] = useState(personne?.nom ?? '')
  const [prenom, setPrenom] = useState(personne?.prenom ?? '')
  const [categorie, setCategorie] = useState<CategoriePersonnel>(personne?.categorie ?? 'MEDECIN')
  const [serviceId, setServiceId] = useState<number | null>(personne?.serviceId ?? null)
  const [numero, setNumero] = useState(personne?.numeroPraticien ?? '')
  const [actif, setActif] = useState(personne?.actif ?? true)
  const [tente, setTente] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<unknown>(null)

  async function enregistrer() {
    setTente(true)
    if (nom.trim() === '') return
    setEnvoi(true)
    setErreur(null)
    const req = { nom: nom.trim(), prenom: texteOuNull(prenom), categorie, serviceId, numeroPraticien: texteOuNull(numero), actif }
    try {
      const p = personne ? await modifierPersonnel(personne.id, req) : await creerPersonnel(req)
      await client.invalidateQueries({ queryKey: CLES_SORTIES.personnel })
      toast.succes(personne ? t('commun.enregistre') : t('personnel.ajoutee', { nom: p.nomComplet }))
      onClose()
    } catch (e) {
      setErreur(e)
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      titre={personne ? t('personnel.modifier') : t('personnel.nouveau')}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button variant="primary" onClick={enregistrer} disabled={envoi}>
            {personne ? t('commun.enregistrer') : t('personnel.ajouter')}
          </Button>
        </>
      }
    >
      <div className="formulaire">
        <Field label={t('personnel.categorie')} requis>
          <select value={categorie} onChange={(e) => setCategorie(e.target.value as CategoriePersonnel)}>
            {CATEGORIES_PERSONNEL.map((c) => (
              <option key={c} value={c}>
                {t(`sorties.type.${c}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('personnel.nom')} requis error={tente && nom.trim() === '' ? t('personnel.nomRequis') : null}>
          <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={80} autoFocus />
        </Field>
        <Field label={t('personnel.prenom')}>
          <input value={prenom} onChange={(e) => setPrenom(e.target.value)} maxLength={80} />
        </Field>
        <Field label={t('personnel.service')}>
          <select value={serviceId ?? ''} onChange={(e) => setServiceId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t('personnel.aucunService')}</option>
            {services.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nom}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('personnel.numeroPraticien')}>
          <input value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={40} />
        </Field>
        {personne && (
          <label className="case">
            <input type="checkbox" checked={actif} onChange={(e) => setActif(e.target.checked)} />
            <span>{t('personnel.actif')}</span>
          </label>
        )}
      </div>
      {erreur !== null && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}
    </Modal>
  )
}
