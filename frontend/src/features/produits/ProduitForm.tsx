import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Field from '../../components/Field'
import { champsErreur, texteOuNull } from '../../components/formulaire'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { useCategories } from '../parametres/api'
import { CLES_PRODUITS, codeSuivant, creerProduit, modifierProduit, type ProduitDto, type ProduitReq } from './api'
import './produits.css'

type Props = {
  initial?: ProduitDto
  /** Code-barres fabricant scanné à rattacher au produit créé (réception d'un article inconnu). */
  codeFabricantInitial?: string
  onEnregistre: (p: ProduitDto) => void
  onAnnuler?: () => void
}

type Valeurs = {
  code: string
  nom: string
  categorieId: string
  formeDosage: string
  uniteBase: string
  unitesParBoite: string
  seuilMin: string
  prixAchat: string
  prixUsage: string
  actif: boolean
}

const CODE = /^[A-Za-z0-9._-]{1,40}$/
const ENTIER = /^\d{1,9}$/
const MONTANT = /^\d{1,10}([.,]\d{1,2})?$/

/** Unités de base proposées ; toute autre saisie reste possible. */
const UNITES = ['unité', 'pièce', 'comprimé', 'gélule', 'ampoule', 'flacon', 'poche', 'sachet', 'tube', 'seringue', 'paire', 'compresse']

const montant = (s: string) => (s.trim() === '' ? 0 : Number(s.trim().replace(',', '.')))
/** Montant reçu de l'API, présenté pour la saisie avec la virgule décimale. */
const saisieMontant = (n: number) => n.toFixed(2).replace('.', ',')

/** Fiche produit à saisir : page de création, fenêtre de modification ou création depuis une réception. */
export default function ProduitForm({ initial, codeFabricantInitial, onEnregistre, onAnnuler }: Props) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const categories = useCategories()
  const listeUnites = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [v, setV] = useState<Valeurs>({
    code: initial?.code ?? '',
    nom: initial?.nom ?? '',
    categorieId: initial ? String(initial.categorieId) : '',
    formeDosage: initial?.formeDosage ?? '',
    uniteBase: initial?.uniteBase ?? 'unité',
    unitesParBoite: String(initial?.unitesParBoite ?? 1),
    seuilMin: String(initial?.seuilMin ?? 0),
    prixAchat: initial ? saisieMontant(initial.prixAchat) : '',
    prixUsage: initial ? saisieMontant(initial.prixUsage) : '',
    actif: initial?.actif ?? true,
  })
  const [erreursLocales, setErreursLocales] = useState<Partial<Record<keyof Valeurs, string>>>({})
  const [tentative, setTentative] = useState(0)
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const [proposition, setProposition] = useState(false)
  const champs = { ...champsErreur(erreur), ...erreursLocales }

  // Après un refus, place le curseur sur le premier champ à corriger.
  useEffect(() => {
    if (tentative > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [tentative])

  const changer = (cle: keyof Valeurs) => (e: { target: { value: string } }) => {
    setV((ancien) => ({ ...ancien, [cle]: e.target.value }))
    setErreursLocales((ancien) => ({ ...ancien, [cle]: undefined }))
  }

  async function proposer() {
    setProposition(true)
    try {
      const code = await codeSuivant()
      setV((ancien) => ({ ...ancien, code }))
      setErreursLocales((ancien) => ({ ...ancien, code: undefined }))
    } catch (err) {
      setErreur(err)
    } finally {
      setProposition(false)
    }
  }

  function verifier(): Partial<Record<keyof Valeurs, string>> {
    const e: Partial<Record<keyof Valeurs, string>> = {}
    const obligatoire = t('produits.obligatoire')
    if (!v.code.trim()) e.code = obligatoire
    else if (!CODE.test(v.code.trim())) e.code = t('produits.codeFormat')
    if (!v.nom.trim()) e.nom = obligatoire
    if (!v.categorieId) e.categorieId = obligatoire
    if (!v.uniteBase.trim()) e.uniteBase = obligatoire
    if (!ENTIER.test(v.unitesParBoite.trim()) || Number(v.unitesParBoite) < 1) e.unitesParBoite = t('produits.entierPositif')
    if (!ENTIER.test(v.seuilMin.trim())) e.seuilMin = t('produits.entier')
    if (v.prixAchat.trim() && !MONTANT.test(v.prixAchat.trim())) e.prixAchat = t('produits.montantFormat')
    if (v.prixUsage.trim() && !MONTANT.test(v.prixUsage.trim())) e.prixUsage = t('produits.montantFormat')
    return e
  }

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    const erreurs = verifier()
    setErreursLocales(erreurs)
    if (Object.keys(erreurs).length > 0) {
      setTentative((n) => n + 1)
      return
    }
    setEnvoi(true)
    setErreur(null)
    const req: ProduitReq = {
      code: v.code.trim(),
      nom: v.nom.trim(),
      categorieId: Number(v.categorieId),
      formeDosage: texteOuNull(v.formeDosage),
      uniteBase: v.uniteBase.trim(),
      unitesParBoite: Number(v.unitesParBoite),
      seuilMin: Number(v.seuilMin),
      prixAchat: montant(v.prixAchat),
      prixUsage: montant(v.prixUsage),
      ...(initial ? { actif: v.actif } : { codesFabricant: codeFabricantInitial ? [codeFabricantInitial] : [] }),
    }
    try {
      const enregistre = initial ? await modifierProduit(initial.id, req) : await creerProduit(req)
      await client.invalidateQueries({ queryKey: CLES_PRODUITS.tous })
      toast.succes(initial ? t('commun.enregistre') : t('produits.cree', { nom: enregistre.nom }))
      onEnregistre(enregistre)
    } catch (err) {
      setErreur(err)
      setTentative((n) => n + 1)
    } finally {
      setEnvoi(false)
    }
  }

  // Une catégorie désactivée reste visible si c'est celle du produit modifié.
  const choix = (categories.data ?? []).filter((c) => c.actif || String(c.id) === v.categorieId)

  return (
    <form ref={formRef} className="formulaire" onSubmit={soumettre} noValidate>
      {codeFabricantInitial && <p className="message-info">{t('produits.codeScanneRattache', { code: codeFabricantInitial })}</p>}
      <div className="grille-produit">
        <Field
          label={t('produits.code')}
          requis
          error={champs.code}
          hint={initial ? undefined : t('produits.codeAide')}
          suffixe={
            initial ? undefined : (
              <Button onClick={proposer} disabled={proposition}>
                {t('produits.proposer')}
              </Button>
            )
          }
        >
          <input value={v.code} onChange={changer('code')} maxLength={40} autoComplete="off" spellCheck={false} />
        </Field>
        <Field label={t('produits.nom')} requis error={champs.nom} className="etendu">
          <input value={v.nom} onChange={changer('nom')} maxLength={200} autoComplete="off" />
        </Field>
        <Field label={t('produits.categorie')} requis error={champs.categorieId}>
          <select value={v.categorieId} onChange={changer('categorieId')}>
            <option value="">{t('produits.choisirCategorie')}</option>
            {choix.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('produits.formeDosage')} error={champs.formeDosage} hint={t('produits.formeDosageAide')} className="etendu">
          <input value={v.formeDosage} onChange={changer('formeDosage')} maxLength={100} />
        </Field>
        <Field label={t('produits.uniteBase')} requis error={champs.uniteBase} hint={t('produits.uniteBaseAide')}>
          <input value={v.uniteBase} onChange={changer('uniteBase')} maxLength={30} list={listeUnites} />
        </Field>
        <Field label={t('produits.unitesParBoite')} requis error={champs.unitesParBoite}>
          <input value={v.unitesParBoite} onChange={changer('unitesParBoite')} inputMode="numeric" />
        </Field>
        <Field label={t('produits.seuilMin')} error={champs.seuilMin} hint={t('produits.seuilMinAide')}>
          <input value={v.seuilMin} onChange={changer('seuilMin')} inputMode="numeric" />
        </Field>
        <Field label={t('produits.prixAchat')} error={champs.prixAchat} hint={t('produits.prixAchatAide')}>
          <input value={v.prixAchat} onChange={changer('prixAchat')} inputMode="decimal" placeholder="0,00" />
        </Field>
        <Field label={t('produits.prixUsage')} error={champs.prixUsage} hint={t('produits.prixUsageAide')}>
          <input value={v.prixUsage} onChange={changer('prixUsage')} inputMode="decimal" placeholder="0,00" />
        </Field>
      </div>
      <datalist id={listeUnites}>
        {UNITES.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      {initial && (
        <label className="case">
          <input type="checkbox" checked={v.actif} onChange={(e) => setV({ ...v, actif: e.target.checked })} />
          {t('produits.actif')}
        </label>
      )}
      {erreur !== null && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}
      <div className="page-actions fin-actions">
        {onAnnuler && <Button onClick={onAnnuler}>{t('commun.annuler')}</Button>}
        <Button type="submit" variant="primary" disabled={envoi}>
          {t('commun.enregistrer')}
        </Button>
      </div>
    </form>
  )
}
