import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Field from '../../components/Field'
import { champsErreur, texteOuNull } from '../../components/formulaire'
import Modal from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { creerFournisseur, modifierFournisseur, type FournisseurDto } from './api'

type Props = { fournisseur?: FournisseurDto; onClose: () => void; onEnregistre?: (f: FournisseurDto) => void }

/** Fiche fournisseur en fenêtre : création ou modification. */
export default function FournisseurForm({ fournisseur, onClose, onEnregistre }: Props) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const formulaire = useId()
  const [v, setV] = useState({
    nom: fournisseur?.nom ?? '',
    telephone: fournisseur?.telephone ?? '',
    adresse: fournisseur?.adresse ?? '',
    registreCommerce: fournisseur?.registreCommerce ?? '',
    notes: fournisseur?.notes ?? '',
    actif: fournisseur?.actif ?? true,
  })
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const champs = champsErreur(erreur)
  const changer = (cle: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [cle]: e.target.value })

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    if (!v.nom.trim()) return
    setEnvoi(true)
    setErreur(null)
    const req = {
      nom: v.nom.trim(),
      telephone: texteOuNull(v.telephone),
      adresse: texteOuNull(v.adresse),
      registreCommerce: texteOuNull(v.registreCommerce),
      notes: texteOuNull(v.notes),
      actif: v.actif,
    }
    try {
      const enregistre = fournisseur ? await modifierFournisseur(fournisseur.id, req) : await creerFournisseur(req)
      await client.invalidateQueries({ queryKey: ['fournisseurs'] })
      toast.succes(fournisseur ? t('commun.enregistre') : t('fournisseurs.cree', { nom: enregistre.nom }))
      onEnregistre?.(enregistre)
      onClose()
    } catch (err) {
      setErreur(err)
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      titre={fournisseur ? t('fournisseurs.modifier') : t('fournisseurs.nouveau')}
      onClose={onClose}
      taille="large"
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button type="submit" form={formulaire} variant="primary" disabled={envoi || !v.nom.trim()}>
            {t('commun.enregistrer')}
          </Button>
        </>
      }
    >
      <form id={formulaire} className="formulaire" onSubmit={soumettre}>
        <div className="grille-champs">
          <Field label={t('fournisseurs.nom')} requis error={champs.nom}>
            <input value={v.nom} onChange={changer('nom')} maxLength={200} autoFocus />
          </Field>
          <Field label={t('fournisseurs.telephone')} error={champs.telephone}>
            <input value={v.telephone} onChange={changer('telephone')} maxLength={50} inputMode="tel" />
          </Field>
          <Field label={t('fournisseurs.registreCommerce')} error={champs.registreCommerce}>
            <input value={v.registreCommerce} onChange={changer('registreCommerce')} maxLength={60} />
          </Field>
        </div>
        <Field label={t('fournisseurs.adresse')} error={champs.adresse}>
          <input value={v.adresse} onChange={changer('adresse')} maxLength={300} />
        </Field>
        <Field label={t('fournisseurs.notes')} hint={t('fournisseurs.notesAide')} error={champs.notes}>
          <textarea value={v.notes} onChange={changer('notes')} maxLength={2000} />
        </Field>
        {fournisseur && (
          <label className="case">
            <input type="checkbox" checked={v.actif} onChange={(e) => setV({ ...v, actif: e.target.checked })} />
            {t('fournisseurs.actif')}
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
