import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatNombre } from '../../format'
import { imprimerEtiquettes, type FormatEtiquette } from '../etiquettes/api'
import type { ReceptionDto } from './api'

const CLE_FORMAT = 'pharma.etiquettes.format'
const FORMATS: FormatEtiquette[] = ['THERMIQUE', 'A4']

function formatMemorise(): FormatEtiquette {
  try {
    const f = localStorage.getItem(CLE_FORMAT)
    return f === 'A4' || f === 'THERMIQUE' ? f : 'THERMIQUE'
  } catch {
    return 'THERMIQUE'
  }
}

type Choix = { coche: boolean; nombre: string }
type Props = { reception: ReceptionDto; onFermer: () => void }

/** Après une réception : étiquettes des boîtes sans code-barres lot/péremption, et autres à la demande. */
export default function EtiquettesDialog({ reception, onFermer }: Props) {
  const { t } = useTranslation()
  const message = useErrorMessage()
  // Lignes qui exigent une étiquette d'abord, puis les autres.
  const lignes = [...reception.lignes].sort((a, b) => Number(b.etiquettesRequises) - Number(a.etiquettesRequises))
  const [choix, setChoix] = useState<Record<number, Choix>>(() =>
    Object.fromEntries(reception.lignes.map((l) => [l.id, { coche: l.etiquettesRequises, nombre: String(l.nombreBoites) }])),
  )
  const [format, setFormat] = useState<FormatEtiquette>(formatMemorise)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<unknown>(null)
  const aucuneRequise = reception.lignes.every((l) => !l.etiquettesRequises)

  const items = lignes
    .filter((l) => choix[l.id].coche && /^\d+$/.test(choix[l.id].nombre) && Number(choix[l.id].nombre) > 0)
    .map((l) => ({ lotId: l.lotId, nombre: Number(choix[l.id].nombre) }))
  const total = items.reduce((s, i) => s + i.nombre, 0)

  const changer = (id: number, c: Partial<Choix>) => setChoix((ancien) => ({ ...ancien, [id]: { ...ancien[id], ...c } }))

  function choisirFormat(f: FormatEtiquette) {
    setFormat(f)
    try {
      localStorage.setItem(CLE_FORMAT, f)
    } catch {
      // Stockage indisponible : le choix vaut pour cette fenêtre seulement.
    }
  }

  async function imprimer() {
    setEnCours(true)
    setErreur(null)
    try {
      await imprimerEtiquettes(format, items)
    } catch (e) {
      setErreur(e)
    } finally {
      setEnCours(false)
    }
  }

  return (
    <Modal
      open
      titre={t('etiquettes.titre')}
      onClose={onFermer}
      taille="large"
      pied={
        <>
          <Button onClick={onFermer}>{t('etiquettes.terminer')}</Button>
          <Button variant="primary" onClick={imprimer} disabled={enCours || total === 0}>
            {t('etiquettes.imprimer', { n: formatNombre(total) })}
          </Button>
        </>
      }
    >
      <div className="formulaire">
        <p>{aucuneRequise ? t('etiquettes.aucuneRequise') : t('etiquettes.intro')}</p>
        <div className="table-conteneur">
          <table className="table">
            <thead>
              <tr>
                <th scope="col" aria-label={t('etiquettes.titre')} />
                <th scope="col">{t('reception.produit')}</th>
                <th scope="col">{t('reception.lot')}</th>
                <th scope="col">{t('reception.peremption')}</th>
                <th scope="col" className="fin">
                  {t('etiquettes.nombre')}
                </th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => {
                const c = choix[l.id]
                return (
                  <tr key={l.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={c.coche}
                        onChange={(e) => changer(l.id, { coche: e.target.checked })}
                        aria-label={t('etiquettes.imprimerLigne', { nom: l.produitNom, lot: l.numeroLot })}
                      />
                    </td>
                    <td>
                      <strong>{l.produitNom}</strong> {l.etiquettesRequises && <span className="muet">({t('etiquettes.requise')})</span>}
                    </td>
                    <td className="code">{l.numeroLot}</td>
                    <td>{formatDate(l.datePeremption)}</td>
                    <td className="fin">
                      <input
                        className="champ-nombre"
                        value={c.nombre}
                        onChange={(e) => changer(l.id, { nombre: e.target.value, coche: true })}
                        inputMode="numeric"
                        aria-label={t('etiquettes.nombreLigne', { nom: l.produitNom, lot: l.numeroLot })}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <fieldset className="choix-format">
          <legend>{t('etiquettes.format')}</legend>
          {FORMATS.map((f) => (
            <label key={f} className="case">
              <input type="radio" name="format-etiquette" checked={format === f} onChange={() => choisirFormat(f)} />
              {t(`etiquettes.${f}`)}
            </label>
          ))}
        </fieldset>
        {erreur !== null && (
          <p className="message-erreur" role="alert">
            {message(erreur)}
          </p>
        )}
      </div>
    </Modal>
  )
}
