import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import Icone from '../../components/Icone'
import Modal from '../../components/Modal'
import ScanInput from '../../components/ScanInput'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatMontant, formatNombre } from '../../format'
import { ajouterCodeFabricant, CLES_PRODUITS, supprimerCodeFabricant, useProduit, type CodeFabricantDto, type ProduitDto } from './api'
import ProduitForm from './ProduitForm'
import './produits.css'
import { ROLES_ECRITURE_PRODUIT } from './ProduitsPage'

export default function ProduitDetailPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const produit = useProduit(id)

  if (produit.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (produit.isError) {
    const introuvable = produit.error instanceof ApiError && produit.error.status === 404
    return (
      <div className="page-message">
        <p className="message-erreur">{introuvable ? t('produits.introuvable') : message(produit.error)}</p>
        <Link to="/produits">{t('produits.retourListe')}</Link>
      </div>
    )
  }
  return <Fiche produit={produit.data} />
}

function Fiche({ produit: p }: { produit: ProduitDto }) {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const [modification, setModification] = useState(false)
  const peutModifier = aRole(...ROLES_ECRITURE_PRODUIT)
  const prixParBoite = p.unitesParBoite > 1 ? ` (${formatMontant(p.prixAchat * p.unitesParBoite)} ${t('produits.laBoite')})` : ''

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/produits">{t('produits.titre')}</Link>
          </p>
          <h1>
            {p.nom} {!p.actif && <Badge>{t('commun.inactif')}</Badge>}
          </h1>
          <p>
            <span className="code-produit">{p.code}</span>
            {p.formeDosage ? `, ${p.formeDosage}` : ''}
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn btn-secondary" to={`/stock/produits/${p.id}`}>
            <Icone nom="stock" />
            {t('produits.stock')}
          </Link>
          {peutModifier && (
            <Button variant="primary" onClick={() => setModification(true)}>
              {t('commun.modifier')}
            </Button>
          )}
        </div>
      </div>

      <section className="panneau" aria-labelledby="titre-fiche">
        <h2 id="titre-fiche" className="panneau-titre">
          {t('produits.fiche')}
        </h2>
        <dl className="fiche">
          <div>
            <dt>{t('produits.categorie')}</dt>
            <dd>{p.categorieNom}</dd>
          </div>
          <div>
            <dt>{t('produits.uniteBase')}</dt>
            <dd>{p.uniteBase}</dd>
          </div>
          <div>
            <dt>{t('produits.unitesParBoite')}</dt>
            <dd>{formatNombre(p.unitesParBoite)}</dd>
          </div>
          <div>
            <dt>{t('produits.seuilMin')}</dt>
            <dd>
              {formatNombre(p.seuilMin)} {p.uniteBase}
            </dd>
          </div>
          <div>
            <dt>{t('produits.prixAchat')}</dt>
            <dd>
              {formatMontant(p.prixAchat)}
              {prixParBoite}
            </dd>
          </div>
          <div>
            <dt>{t('produits.prixUsage')}</dt>
            <dd>{formatMontant(p.prixUsage)}</dd>
          </div>
        </dl>
      </section>

      <CodesFabricant produit={p} peutModifier={peutModifier} />

      {modification && (
        <Modal open titre={t('produits.modifier')} onClose={() => setModification(false)} taille="large">
          <ProduitForm initial={p} onEnregistre={() => setModification(false)} onAnnuler={() => setModification(false)} />
        </Modal>
      )}
    </>
  )
}

function CodesFabricant({ produit: p, peutModifier }: { produit: ProduitDto; peutModifier: boolean }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [erreur, setErreur] = useState<unknown>(null)
  const [aRetirer, setARetirer] = useState<CodeFabricantDto | null>(null)
  const [enCours, setEnCours] = useState(false)

  const rafraichir = () => client.invalidateQueries({ queryKey: CLES_PRODUITS.tous })

  async function ajouter(code: string) {
    setErreur(null)
    setEnCours(true)
    try {
      await ajouterCodeFabricant(p.id, code)
      await rafraichir()
      toast.succes(t('produits.codeAjoute'))
    } catch (err) {
      setErreur(err)
    } finally {
      setEnCours(false)
    }
  }

  async function retirer(c: CodeFabricantDto) {
    setEnCours(true)
    try {
      await supprimerCodeFabricant(p.id, c.id)
      await rafraichir()
      toast.succes(t('produits.codeRetire'))
      setARetirer(null)
    } catch (err) {
      setErreur(err)
      setARetirer(null)
    } finally {
      setEnCours(false)
    }
  }

  return (
    <section className="panneau" aria-labelledby="titre-codes">
      <h2 id="titre-codes" className="panneau-titre">
        {t('produits.codesFabricant')}
      </h2>
      <p className="texte-secondaire">{t('produits.codesFabricantIntro')}</p>
      {p.codesFabricant.length === 0 ? (
        <p className="texte-secondaire">{t('produits.codesFabricantVide')}</p>
      ) : (
        <ul className="codes-fabricant">
          {p.codesFabricant.map((c) => (
            <li key={c.id}>
              <span className="code-produit">{c.code}</span>
              <Badge ton="info">{t(`produits.typeCode.${c.type}`)}</Badge>
              {peutModifier && (
                <Button taille="petite" variant="ghost" onClick={() => setARetirer(c)}>
                  {t('produits.retirer')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {peutModifier && (
        <div className="scan-code-fabricant">
          <ScanInput label={t('produits.scanCodeFabricant')} onScan={ajouter} disabled={enCours} />
        </div>
      )}
      {erreur !== null && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}
      <ConfirmDialog
        open={aRetirer !== null}
        titre={t('produits.retirerTitre')}
        message={aRetirer ? t('produits.retirerMessage', { code: aRetirer.code, nom: p.nom }) : ''}
        libelleConfirmer={t('produits.retirer')}
        danger
        enCours={enCours}
        onConfirmer={() => aRetirer && retirer(aRetirer)}
        onAnnuler={() => setARetirer(null)}
      />
    </section>
  )
}
