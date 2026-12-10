import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../auth/AuthContext'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useErrorMessage } from '../../components/useErrorMessage'
import { quantiteLisible } from '../achats/quantites'
import { DatePeremption, EtiquetteLot } from '../stock/affichage'
import '../stock/stock.css'
import { useMonStock, type LotEmplacementDto } from './api'
import './ma-pharmacie.css'

type Produit = { id: number; code: string; nom: string; uniteBase: string; unitesParBoite: number; lots: LotEmplacementDto[] }

/** Minuscules sans accents, pour chercher « cefazoline » comme « Céfazoline ». */
const normaliser = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Regroupe les lots par produit, dans l'ordre reçu du serveur. */
function parProduit(lots: LotEmplacementDto[]): Produit[] {
  const produits = new Map<number, Produit>()
  for (const l of lots) {
    const p = produits.get(l.produitId) ?? {
      id: l.produitId,
      code: l.produitCode,
      nom: l.produitNom,
      uniteBase: l.uniteBase,
      unitesParBoite: l.unitesParBoite,
      lots: [],
    }
    p.lots.push(l)
    produits.set(l.produitId, p)
  }
  return [...produits.values()]
}

export default function MaPharmaciePage() {
  const { t } = useTranslation()
  const { me } = useAuth()
  const message = useErrorMessage()
  const stock = useMonStock()
  const [recherche, setRecherche] = useState('')
  const produits = useMemo(() => parProduit(stock.data ?? []), [stock.data])
  const q = normaliser(recherche.trim())
  const visibles = q
    ? produits.filter(
        (p) => normaliser(p.nom).includes(q) || normaliser(p.code).includes(q) || p.lots.some((l) => normaliser(l.numeroLot).includes(q)),
      )
    : produits

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('maPharmacie.titre')}</h1>
          <p>{me?.emplacementNom}</p>
        </div>
      </div>
      {stock.isPending && <p role="status">{t('commun.chargement')}</p>}
      {stock.isError && <p className="message-erreur">{message(stock.error)}</p>}
      {stock.data && produits.length === 0 && (
        <div className="table-vide">
          <EmptyState titre={t('maPharmacie.vide')} texte={t('maPharmacie.videTexte')} />
        </div>
      )}
      {produits.length > 0 && (
        <>
          <div className="barre-filtres">
            <Field label={t('commun.rechercher')}>
              <input
                type="search"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                placeholder={t('maPharmacie.rechercheAide')}
              />
            </Field>
            <p className="mp-compte">{t('maPharmacie.nombreProduits', { count: visibles.length })}</p>
          </div>
          {visibles.length === 0 && <p className="muet">{t('maPharmacie.aucunResultat', { q: recherche.trim() })}</p>}
          <div className="mp-produits">
            {visibles.map((p) => (
              <BlocProduit key={p.id} produit={p} />
            ))}
          </div>
        </>
      )}
    </>
  )
}

function BlocProduit({ produit: p }: { produit: Produit }) {
  const { t } = useTranslation()
  const titre = useId()
  const total = p.lots.reduce((s, l) => s + l.quantite, 0)
  const lisible = (n: number) => quantiteLisible(t, n, p.unitesParBoite, p.uniteBase)
  return (
    <section className="mp-produit" aria-labelledby={titre}>
      <header className="mp-produit-entete">
        <span className="code">{p.code}</span>
        <h2 id={titre}>{p.nom}</h2>
        <p className="mp-total">{t('maPharmacie.total', { quantite: lisible(total) })}</p>
      </header>
      <table className="table mp-lots">
        <caption className="visually-hidden">{t('maPharmacie.lotsDe', { nom: p.nom })}</caption>
        <thead>
          <tr>
            <th scope="col">{t('mouvements.lot')}</th>
            <th scope="col">{t('maPharmacie.peremption')}</th>
            <th scope="col" className="fin">
              {t('mouvements.quantite')}
            </th>
          </tr>
        </thead>
        <tbody>
          {p.lots.map((l) => (
            <tr key={l.lotId}>
              <td>
                <EtiquetteLot numero={l.numeroLot} datePeremption={l.datePeremption} />
              </td>
              <td>
                <DatePeremption iso={l.datePeremption} />
              </td>
              <td className="fin quantite">{lisible(l.quantite)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
