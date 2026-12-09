import { useQueryClient } from '@tanstack/react-query'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Field from '../../components/Field'
import { champsErreur, texteOuNull } from '../../components/formulaire'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import {
  CLE_ETABLISSEMENT,
  envoyerLogo,
  modifierEtablissement,
  urlLogo,
  useEtablissement,
  type EtablissementDto,
} from '../etablissement/api'
import './parametres.css'

/** Nom, coordonnées, identifiants légaux et logo, imprimés en tête des documents. */
export default function EtablissementPage() {
  const { t } = useTranslation()
  const etablissement = useEtablissement()
  const message = useErrorMessage()

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('etablissement.titre')}</h1>
          <p>{t('etablissement.intro')}</p>
        </div>
      </div>
      {etablissement.isError && <p className="message-erreur">{message(etablissement.error)}</p>}
      {etablissement.data && (
        <div className="etablissement-grille">
          <Formulaire etablissement={etablissement.data} />
          <Logo version={etablissement.data.logoVersion} />
        </div>
      )}
    </>
  )
}

type Valeurs = Record<keyof Omit<EtablissementDto, 'logoVersion'>, string>

const REQUIS = ['nomFr', 'nomAr', 'nomCourt'] as const

function Formulaire({ etablissement }: { etablissement: EtablissementDto }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [v, setV] = useState<Valeurs>({
    nomFr: etablissement.nomFr,
    nomAr: etablissement.nomAr,
    nomCourt: etablissement.nomCourt,
    activite: etablissement.activite ?? '',
    adresse: etablissement.adresse ?? '',
    telephones: etablissement.telephones ?? '',
    email: etablissement.email ?? '',
    registreCommerce: etablissement.registreCommerce ?? '',
    nif: etablissement.nif ?? '',
    nis: etablissement.nis ?? '',
    article: etablissement.article ?? '',
    rib: etablissement.rib ?? '',
  })
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const champs = champsErreur(erreur)
  const incomplet = REQUIS.some((cle) => !v[cle].trim())
  const changer = (cle: keyof Valeurs) => (e: { target: { value: string } }) => setV({ ...v, [cle]: e.target.value })

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    if (incomplet) return
    setEnvoi(true)
    setErreur(null)
    try {
      const enregistre = await modifierEtablissement({
        nomFr: v.nomFr.trim(),
        nomAr: v.nomAr.trim(),
        nomCourt: v.nomCourt.trim(),
        activite: texteOuNull(v.activite),
        adresse: texteOuNull(v.adresse),
        telephones: texteOuNull(v.telephones),
        email: texteOuNull(v.email),
        registreCommerce: texteOuNull(v.registreCommerce),
        nif: texteOuNull(v.nif),
        nis: texteOuNull(v.nis),
        article: texteOuNull(v.article),
        rib: texteOuNull(v.rib),
      })
      client.setQueryData(CLE_ETABLISSEMENT, enregistre)
      toast.succes(t('commun.enregistre'))
    } catch (err) {
      setErreur(err)
      if (Object.keys(champsErreur(err)).length === 0) toast.erreur(message(err))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <form className="formulaire" onSubmit={soumettre}>
      <section className="panneau" aria-labelledby="etab-identite">
        <h2 id="etab-identite" className="panneau-titre">
          {t('etablissement.identite')}
        </h2>
        <div className="formulaire">
          <Field label={t('etablissement.nomFr')} requis error={champs.nomFr}>
            <input value={v.nomFr} onChange={changer('nomFr')} maxLength={200} />
          </Field>
          <Field label={t('etablissement.nomAr')} requis error={champs.nomAr}>
            <input value={v.nomAr} onChange={changer('nomAr')} maxLength={200} dir="rtl" lang="ar" />
          </Field>
          <div className="grille-champs etablissement-ligne">
            <Field
              label={t('etablissement.nomCourt')}
              requis
              hint={t('etablissement.nomCourtAide')}
              error={champs.nomCourt}
            >
              <input value={v.nomCourt} onChange={changer('nomCourt')} maxLength={60} />
            </Field>
            <Field label={t('etablissement.activite')} hint={t('etablissement.activiteAide')} error={champs.activite}>
              <input value={v.activite} onChange={changer('activite')} maxLength={200} />
            </Field>
          </div>
        </div>
      </section>

      <section className="panneau" aria-labelledby="etab-coordonnees">
        <h2 id="etab-coordonnees" className="panneau-titre">
          {t('etablissement.coordonnees')}
        </h2>
        <div className="formulaire">
          <Field label={t('etablissement.adresse')} error={champs.adresse}>
            <input value={v.adresse} onChange={changer('adresse')} maxLength={300} />
          </Field>
          <Field label={t('etablissement.telephones')} error={champs.telephones}>
            <input value={v.telephones} onChange={changer('telephones')} maxLength={200} inputMode="tel" />
          </Field>
          <div className="grille-champs etablissement-ligne">
            <Field label={t('etablissement.email')} error={champs.email}>
              <input type="email" value={v.email} onChange={changer('email')} maxLength={120} />
            </Field>
          </div>
        </div>
      </section>

      <section className="panneau" aria-labelledby="etab-legal">
        <h2 id="etab-legal" className="panneau-titre">
          {t('etablissement.legal')}
        </h2>
        <p className="etablissement-aide">{t('etablissement.legalAide')}</p>
        <div className="grille-champs">
          <Field label={t('etablissement.registreCommerce')} error={champs.registreCommerce}>
            <input value={v.registreCommerce} onChange={changer('registreCommerce')} maxLength={60} />
          </Field>
          <Field label={t('etablissement.nif')} error={champs.nif}>
            <input value={v.nif} onChange={changer('nif')} maxLength={40} inputMode="numeric" />
          </Field>
          <Field label={t('etablissement.nis')} error={champs.nis}>
            <input value={v.nis} onChange={changer('nis')} maxLength={40} inputMode="numeric" />
          </Field>
          <Field label={t('etablissement.article')} error={champs.article}>
            <input value={v.article} onChange={changer('article')} maxLength={40} inputMode="numeric" />
          </Field>
          <Field label={t('etablissement.rib')} error={champs.rib}>
            <input value={v.rib} onChange={changer('rib')} maxLength={60} inputMode="numeric" />
          </Field>
        </div>
      </section>

      <div className="etablissement-actions">
        <Button type="submit" variant="primary" disabled={envoi || incomplet}>
          {t('commun.enregistrer')}
        </Button>
      </div>
    </form>
  )
}

/** Le logo part dès que le fichier est choisi : pas de bouton à oublier. */
function Logo({ version }: { version: number }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [envoi, setEnvoi] = useState(false)

  async function choisir(e: ChangeEvent<HTMLInputElement>) {
    const champ = e.target
    const fichier = champ.files?.[0]
    if (!fichier) return
    setEnvoi(true)
    try {
      client.setQueryData(CLE_ETABLISSEMENT, await envoyerLogo(fichier))
      toast.succes(t('etablissement.logoEnvoye'))
    } catch (err) {
      toast.erreur(message(err))
    } finally {
      setEnvoi(false)
      champ.value = ''
    }
  }

  return (
    <section className="panneau etablissement-logo" aria-labelledby="etab-logo">
      <h2 id="etab-logo" className="panneau-titre">
        {t('etablissement.logo')}
      </h2>
      <div className="logo-apercu">
        <img src={urlLogo(version)} alt={t('etablissement.logoActuel')} />
      </div>
      <label className={`btn btn-secondary logo-choisir${envoi ? ' logo-envoi' : ''}`}>
        <input
          type="file"
          accept="image/png,image/jpeg"
          className="visually-hidden"
          onChange={choisir}
          disabled={envoi}
        />
        {envoi ? t('etablissement.logoEnCours') : t('etablissement.choisirLogo')}
      </label>
      <p className="etablissement-aide">{t('etablissement.logoAide')}</p>
    </section>
  )
}
