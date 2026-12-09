import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Badge from '../../components/Badge'
import { formatDate, formatMontant, formatNombre } from '../../format'
import type { FournisseurSuggereDto, LigneBonDto, PrixLigneDto, SuggestionDto } from './api'

type Props = {
  suggestion: SuggestionDto
  lignes: LigneBonDto[]
  enCours: boolean
  onChoisir: (fournisseurId: number) => void
}

/** Comparaison des fournisseurs pour un bon ; le nom choisit le fournisseur, la bascule déplie les prix ligne à ligne. */
export default function TableSuggestion({ suggestion, lignes, enCours, onChoisir }: Props) {
  const { t } = useTranslation()
  const [ouverts, setOuverts] = useState<ReadonlySet<number>>(new Set())
  const basculer = (id: number) =>
    setOuverts((avant) => {
      const apres = new Set(avant)
      if (!apres.delete(id)) apres.add(id)
      return apres
    })

  return (
    <div className="table-conteneur">
      <table className="table table-suggestion">
        <caption className="visually-hidden">{t('achats.choix.legende')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('achats.choix.fournisseur')}</th>
            <th scope="col" className="nombre">
              {t('achats.choix.couverts')}
            </th>
            <th scope="col" className="nombre">
              {t('achats.choix.total')}
            </th>
            <th scope="col">{t('achats.choix.delai')}</th>
            <th scope="col">{t('achats.choix.derniere')}</th>
            <th scope="col">
              <span className="visually-hidden">{t('achats.choix.detailColonne')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {suggestion.fournisseurs.map((f) => {
            const ouvert = ouverts.has(f.fournisseurId)
            const idDetail = `prix-fournisseur-${f.fournisseurId}`
            return (
              <Fragment key={f.fournisseurId}>
                <tr className={ouvert ? 'ligne-ouverte' : undefined}>
                  <td>
                    <div className="suggestion-nom">
                      <button type="button" className="lien-fournisseur" onClick={() => onChoisir(f.fournisseurId)} disabled={enCours}>
                        {f.nom}
                      </button>
                      {f.moinsCher && <Badge ton="succes">{t('achats.choix.moinsCher')}</Badge>}
                      {f.plusRapide && <Badge ton="info">{t('achats.choix.plusRapide')}</Badge>}
                    </div>
                  </td>
                  <td className="nombre">
                    {f.lignesCouvertes} / {suggestion.nombreLignes}
                  </td>
                  <td className="nombre">
                    <span className="montant">{formatMontant(f.totalEstime)}</span>
                    {f.partiel && (
                      <span className="sous-texte alerte">{t('achats.choix.partiel', { count: f.lignesSansPrix })}</span>
                    )}
                  </td>
                  <td>
                    <Delai f={f} />
                  </td>
                  <td>{f.derniereLivraison ? formatDate(f.derniereLivraison) : <span className="muet">—</span>}</td>
                  <td className="fin">
                    <button
                      type="button"
                      className="bascule-detail"
                      aria-expanded={ouvert}
                      aria-controls={idDetail}
                      aria-label={t('achats.choix.detail', { nom: f.nom })}
                      onClick={() => basculer(f.fournisseurId)}
                    >
                      {t('achats.choix.prixParLigne')}
                      <span className="chevron" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
                {ouvert && (
                  <tr id={idDetail} className="ligne-detail">
                    <td colSpan={6}>
                      <DetailPrix prix={f.lignes} lignes={lignes} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Delai({ f }: { f: FournisseurSuggereDto }) {
  const { t } = useTranslation()
  if (f.sourceDelai === 'INCONNU' || f.delaiJours === null) return <span className="muet">{t('achats.choix.delaiInconnu')}</span>
  const n = formatNombre(f.delaiJours)
  return <>{f.sourceDelai === 'HABITUEL' ? t('achats.choix.joursHabituel', { n }) : t('achats.choix.jours', { n })}</>
}

function DetailPrix({ prix, lignes }: { prix: PrixLigneDto[]; lignes: LigneBonDto[] }) {
  const { t } = useTranslation()
  const parLigne = new Map(lignes.map((l) => [l.id, l]))
  return (
    <table className="table-prix">
      <thead>
        <tr>
          <th scope="col">{t('achats.editeur.produit')}</th>
          <th scope="col" className="nombre">
            {t('achats.choix.prix')}
          </th>
          <th scope="col">{t('achats.choix.source')}</th>
          <th scope="col" className="nombre">
            {t('achats.choix.montant')}
          </th>
        </tr>
      </thead>
      <tbody>
        {prix.map((p) => {
          const l = parLigne.get(p.ligneId)
          const unite = l?.mode === 'UNITE' ? l.uniteBase : t('achats.choix.boite')
          return (
            <tr key={p.ligneId}>
              <td>{l?.produitNom ?? p.produitId}</td>
              {p.source === 'INCONNU' || p.prixUnitaire === null ? (
                <td colSpan={3} className="alerte-texte">
                  {t('achats.choix.prixInconnu')}
                </td>
              ) : (
                <>
                  <td className="nombre">
                    {formatMontant(p.prixUnitaire)} <span className="muet">/ {unite}</span>
                  </td>
                  <td className="muet">{t(`achats.choix.source${p.source}`)}</td>
                  <td className="nombre">{p.montant === null ? '—' : formatMontant(p.montant)}</td>
                </>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
