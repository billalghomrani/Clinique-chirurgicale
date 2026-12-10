import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import { quantiteLisible } from '../achats/quantites'
import type { LigneEnvoiDto, MotifReception } from './api'

export type MotifEcart = { motif: MotifReception | ''; texte: string }
type Ecart = { ligne: LigneEnvoiDto; recu: number; ecart: number }

const MOTIFS: MotifReception[] = ['MANQUANT', 'ENDOMMAGE', 'AUTRE']
export const motifValide = (m: MotifEcart | undefined) => !!m && m.motif !== '' && (m.motif !== 'AUTRE' || m.texte.trim() !== '')

/** Lots reçus en moins : un motif par lot avant de confirmer, pour que la pharmacie centrale puisse traiter l'écart. */
export default function EcartsReceptionModal({
  ecarts,
  enCours,
  onConfirmer,
  onAnnuler,
}: {
  ecarts: Ecart[]
  enCours: boolean
  onConfirmer: (motifs: Record<number, MotifEcart>) => void
  onAnnuler: () => void
}) {
  const { t } = useTranslation()
  const [motifs, setMotifs] = useState<Record<number, MotifEcart>>({})
  const changer = (id: number, m: Partial<MotifEcart>) =>
    setMotifs((avant) => ({ ...avant, [id]: { ...(avant[id] ?? { motif: '', texte: '' }), ...m } }))
  const complet = ecarts.every((e) => motifValide(motifs[e.ligne.id]))

  return (
    <Modal
      open
      taille="large"
      titre={t('receptionEnvoi.ecartsTitre')}
      onClose={onAnnuler}
      pied={
        <>
          <Button onClick={onAnnuler}>{t('commun.annuler')}</Button>
          <Button variant="primary" onClick={() => onConfirmer(motifs)} disabled={!complet || enCours}>
            {t('receptionEnvoi.confirmer')}
          </Button>
        </>
      }
    >
      <p>{t('receptionEnvoi.ecartsIntro')}</p>
      <div className="table-conteneur">
        <table className="table table-ecarts-reception">
          <caption className="visually-hidden">{t('receptionEnvoi.ecartsTitre')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('demandes.produit')}</th>
              <th scope="col">{t('mouvements.lot')}</th>
              <th scope="col" className="fin">
                {t('demandes.envoye')}
              </th>
              <th scope="col" className="fin">
                {t('demandes.recu')}
              </th>
              <th scope="col" className="fin">
                {t('receptionEnvoi.ecart')}
              </th>
              <th scope="col">{t('receptionEnvoi.motif')}</th>
            </tr>
          </thead>
          <tbody>
            {ecarts.map(({ ligne: l, recu, ecart }) => {
              const lisible = (n: number) => quantiteLisible(t, n, l.unitesParBoite, l.uniteBase)
              const m = motifs[l.id]
              const nom = `${l.produitNom}, ${t('receptionEnvoi.lotN', { lot: l.numeroLot })}`
              return (
                <tr key={l.id}>
                  <td>{l.produitNom}</td>
                  <td className="code">{l.numeroLot}</td>
                  <td className="fin">{lisible(l.quantiteEnvoyee)}</td>
                  <td className="fin">{lisible(recu)}</td>
                  <td className="fin">
                    <strong>{lisible(ecart)}</strong>
                  </td>
                  <td>
                    <div className="ecart-motif">
                      <select
                        className="champ"
                        aria-label={`${t('receptionEnvoi.motif')}, ${nom}`}
                        value={m?.motif ?? ''}
                        onChange={(e) => changer(l.id, { motif: e.target.value as MotifReception | '' })}
                      >
                        <option value="">{t('receptionEnvoi.choisirMotif')}</option>
                        {MOTIFS.map((motif) => (
                          <option key={motif} value={motif}>
                            {t(`demandes.motifsReception.${motif}`)}
                          </option>
                        ))}
                      </select>
                      {m?.motif === 'AUTRE' && (
                        <input
                          className="champ"
                          maxLength={300}
                          aria-label={`${t('receptionEnvoi.precisez')}, ${nom}`}
                          placeholder={t('receptionEnvoi.precisez')}
                          value={m.texte}
                          onChange={(e) => changer(l.id, { texte: e.target.value })}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  )
}
