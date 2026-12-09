import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Role } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import DataTable from '../../components/DataTable'
import Field from '../../components/Field'
import { champsErreur } from '../../components/formulaire'
import Icone from '../../components/Icone'
import Modal from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import {
  changerMotDePasse,
  CLES,
  creerUtilisateur,
  modifierUtilisateur,
  useEmplacements,
  useUtilisateurs,
  type UtilisateurDto,
} from './api'
import './parametres.css'

const ROLES: Role[] = ['ADMIN', 'PHARMACIEN', 'PREPARATEUR', 'CONSULTATION', 'SATELLITE']

type Fenetre = { type: 'creer' } | { type: 'modifier'; u: UtilisateurDto } | { type: 'motDePasse'; u: UtilisateurDto }

export default function UtilisateursPage() {
  const { t } = useTranslation()
  const utilisateurs = useUtilisateurs()
  const message = useErrorMessage()
  const [fenetre, setFenetre] = useState<Fenetre | null>(null)

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('utilisateurs.titre')}</h1>
          <p>{t('utilisateurs.intro')}</p>
        </div>
        <Button variant="primary" onClick={() => setFenetre({ type: 'creer' })}>
          <Icone nom="plus" />
          {t('utilisateurs.ajouter')}
        </Button>
      </div>
      {utilisateurs.isError && <p className="message-erreur">{message(utilisateurs.error)}</p>}
      {utilisateurs.data && (
        <DataTable<UtilisateurDto>
          legende={t('utilisateurs.titre')}
          lignes={utilisateurs.data}
          cleLigne={(u) => u.id}
          vide={null}
          colonnes={[
            { cle: 'username', titre: t('utilisateurs.identifiant'), rendu: (u) => <span className="code">{u.username}</span> },
            { cle: 'nomComplet', titre: t('utilisateurs.nomComplet') },
            { cle: 'role', titre: t('utilisateurs.role'), rendu: (u) => t(`roles.${u.role}`) },
            {
              cle: 'pharmacie',
              titre: t('utilisateurs.pharmacie'),
              rendu: (u) => u.emplacementNom ?? <span className="muet">—</span>,
            },
            {
              cle: 'actif',
              titre: t('commun.statut'),
              rendu: (u) => (u.actif ? <Badge ton="succes">{t('commun.actif')}</Badge> : <Badge>{t('commun.inactif')}</Badge>),
            },
            {
              cle: 'actions',
              titre: <span className="visually-hidden">{t('commun.actions')}</span>,
              alignement: 'end',
              rendu: (u) => (
                <div className="page-actions fin-actions">
                  <Button taille="petite" variant="ghost" onClick={() => setFenetre({ type: 'modifier', u })}>
                    {t('commun.modifier')}
                  </Button>
                  <Button taille="petite" variant="ghost" onClick={() => setFenetre({ type: 'motDePasse', u })}>
                    {t('utilisateurs.changerMotDePasse')}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}
      {fenetre?.type === 'creer' && <UtilisateurModal onClose={() => setFenetre(null)} />}
      {fenetre?.type === 'modifier' && <UtilisateurModal utilisateur={fenetre.u} onClose={() => setFenetre(null)} />}
      {fenetre?.type === 'motDePasse' && <MotDePasseModal utilisateur={fenetre.u} onClose={() => setFenetre(null)} />}
    </>
  )
}

function UtilisateurModal({ utilisateur, onClose }: { utilisateur?: UtilisateurDto; onClose: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const formulaire = useId()
  const [username, setUsername] = useState(utilisateur?.username ?? '')
  const [nomComplet, setNomComplet] = useState(utilisateur?.nomComplet ?? '')
  const [role, setRole] = useState<Role>(utilisateur?.role ?? 'PREPARATEUR')
  const [actif, setActif] = useState(utilisateur?.actif ?? true)
  const [emplacementId, setEmplacementId] = useState<number | null>(utilisateur?.emplacementId ?? null)
  const emplacements = useEmplacements()
  // Pharmacies proposées : les blocs actifs, plus celle déjà rattachée au compte même si elle a été désactivée.
  const pharmacies = (emplacements.data ?? []).filter(
    (e) => e.type === 'SATELLITE' && (e.actif || e.id === utilisateur?.emplacementId),
  )
  const satellite = role === 'SATELLITE'
  const [motDePasse, setMotDePasse] = useState('')
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const champs = champsErreur(erreur)

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    setEnvoi(true)
    setErreur(null)
    const pharmacie = satellite ? emplacementId : null
    try {
      if (utilisateur) {
        await modifierUtilisateur(utilisateur.id, { nomComplet: nomComplet.trim(), role, actif, emplacementId: pharmacie })
      } else {
        await creerUtilisateur({
          username: username.trim(),
          nomComplet: nomComplet.trim(),
          role,
          motDePasse,
          emplacementId: pharmacie,
        })
      }
      await client.invalidateQueries({ queryKey: CLES.utilisateurs })
      toast.succes(utilisateur ? t('commun.enregistre') : t('utilisateurs.cree', { nom: nomComplet.trim() }))
      onClose()
    } catch (err) {
      setErreur(err)
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      titre={utilisateur ? t('utilisateurs.modifier') : t('utilisateurs.nouveau')}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button type="submit" form={formulaire} variant="primary" disabled={envoi}>
            {utilisateur ? t('commun.enregistrer') : t('utilisateurs.ajouter')}
          </Button>
        </>
      }
    >
      <form id={formulaire} className="formulaire" onSubmit={soumettre}>
        {!utilisateur && (
          <Field label={t('utilisateurs.identifiant')} requis hint={t('utilisateurs.identifiantAide')} error={champs.username}>
            <input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoFocus />
          </Field>
        )}
        <Field label={t('utilisateurs.nomComplet')} requis error={champs.nomComplet}>
          <input value={nomComplet} onChange={(e) => setNomComplet(e.target.value)} />
        </Field>
        <Field label={t('utilisateurs.role')} requis hint={t(`utilisateurs.roleAide.${role}`)}>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`roles.${r}`)}
              </option>
            ))}
          </select>
        </Field>
        {satellite && (
          <Field
            label={t('utilisateurs.pharmacie')}
            requis
            hint={pharmacies.length === 0 && emplacements.isSuccess ? t('utilisateurs.aucunePharmacie') : undefined}
            error={champs.emplacementId}
          >
            <select
              value={emplacementId ?? ''}
              onChange={(e) => setEmplacementId(e.target.value ? Number(e.target.value) : null)}
              required
            >
              <option value="">{t('utilisateurs.choisirPharmacie')}</option>
              {pharmacies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nom}
                </option>
              ))}
            </select>
          </Field>
        )}
        {!utilisateur && (
          <Field label={t('utilisateurs.motDePasse')} requis hint={t('utilisateurs.motDePasseAide')} error={champs.motDePasse}>
            <input type="password" autoComplete="new-password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} />
          </Field>
        )}
        {utilisateur && (
          <label className="case">
            <input type="checkbox" checked={actif} onChange={(e) => setActif(e.target.checked)} />
            {t('utilisateurs.compteActif')}
          </label>
        )}
        {erreur !== null && (
          <p className="message-erreur" role="alert">
            {message(erreur)}
          </p>
        )}
      </form>
    </Modal>
  )
}

function MotDePasseModal({ utilisateur, onClose }: { utilisateur: UtilisateurDto; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const message = useErrorMessage()
  const formulaire = useId()
  const [motDePasse, setMotDePasse] = useState('')
  const [erreur, setErreur] = useState<unknown>(null)

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    setErreur(null)
    try {
      await changerMotDePasse(utilisateur.id, motDePasse)
      toast.succes(t('utilisateurs.motDePasseChange', { nom: utilisateur.nomComplet }))
      onClose()
    } catch (err) {
      setErreur(err)
    }
  }

  return (
    <Modal
      open
      titre={t('utilisateurs.nouveauMotDePasse', { nom: utilisateur.nomComplet })}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button type="submit" form={formulaire} variant="primary" disabled={motDePasse.length < 8}>
            {t('utilisateurs.changerMotDePasse')}
          </Button>
        </>
      }
    >
      <form id={formulaire} className="formulaire" onSubmit={soumettre}>
        <Field label={t('utilisateurs.motDePasse')} requis hint={t('utilisateurs.motDePasseAide')} error={champsErreur(erreur).motDePasse}>
          <input type="password" autoComplete="new-password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} autoFocus />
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
