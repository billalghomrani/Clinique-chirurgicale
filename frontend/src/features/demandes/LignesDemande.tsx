import { useTranslation } from 'react-i18next'
import { quantiteLisible } from '../achats/quantites'
import type { DemandeDto, LigneDemandeDto } from './api'

/** Lignes d'une demande en lecture : demandé, accordé (et pourquoi moins), envoyé, reçu. */
export default function LignesDemande({ demande: d }: { demande: DemandeDto }) {
  const { t } = useTranslation()
  const vide = <span className="muet">—</span>

  function recu(l: LigneDemandeDto): number | null {
    const envois = d.envois.filter((e) => e.ligneDemandeId === l.id)
    if (envois.length === 0 || envois.some((e) => e.quantiteRecue === null)) return null
    return envois.reduce((s, e) => s + (e.quantiteRecue ?? 0), 0)
  }

  return (
    <section className="panneau" aria-labelledby="demande-lignes">
      <h2 id="demande-lignes" className="panneau-titre">
        {t('demandes.editeur.produits')}
      </h2>
      <div className="table-conteneur">
        <table className="table table-demande">
          <caption className="visually-hidden">{t('demandes.editeur.produits')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('demandes.produit')}</th>
              <th scope="col" className="fin">
                {t('demandes.demande')}
              </th>
              <th scope="col" className="fin">
                {t('demandes.accorde')}
              </th>
              <th scope="col" className="fin">
                {t('demandes.envoye')}
              </th>
              <th scope="col" className="fin">
                {t('demandes.recu')}
              </th>
            </tr>
          </thead>
          <tbody>
            {d.lignes.map((l) => {
              const lisible = (n: number) => quantiteLisible(t, n, l.unitesParBoite, l.uniteBase)
              const moins = l.quantiteAccordee !== null && l.quantiteAccordee < l.quantiteDemandee
              const quantiteRecue = recu(l)
              return (
                <tr key={l.id}>
                  <td>
                    <div className="cellule-produit">
                      <strong>{l.produitNom}</strong>
                      <span>
                        <span className="code">{l.produitCode}</span>
                        {l.formeDosage ? `, ${l.formeDosage}` : ''}
                      </span>
                    </div>
                  </td>
                  <td className="fin">{lisible(l.quantiteDemandee)}</td>
                  <td className="fin">
                    {l.quantiteAccordee === null ? vide : lisible(l.quantiteAccordee)}
                    {moins && l.motif && (
                      <span className="sous-texte alerte">
                        {l.motif === 'AUTRE' && l.motifTexte ? l.motifTexte : t(`demandes.motifsAccord.${l.motif}`)}
                      </span>
                    )}
                  </td>
                  <td className="fin">{d.expedieeLe ? lisible(l.quantiteEnvoyee) : vide}</td>
                  <td className="fin">
                    {quantiteRecue === null ? vide : lisible(quantiteRecue)}
                    {quantiteRecue !== null && quantiteRecue < l.quantiteEnvoyee && (
                      <span className="sous-texte alerte">
                        {t('demandes.ecartDe', { quantite: lisible(l.quantiteEnvoyee - quantiteRecue) })}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
