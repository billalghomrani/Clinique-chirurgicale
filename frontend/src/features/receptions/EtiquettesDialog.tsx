import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatNombre } from '../../format'
import { imprimerEtiquettes, type FormatEtiquette, type LigneEtiquette } from '../etiquettes/api'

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
type Props = { lignes: LigneEtiquette[]; onFermer: () => void }

/** Étiquettes de lots : celles qui sont nécessaires sont cochées, les autres s'ajoutent à la demande. */
export default function EtiquettesDialog({ lignes: initiales, onFermer }: Props) {
  const { t } = useTranslation()
  const message = useErrorMessage()
  // Lignes qui exigent une étiquette d'abord, puis les autres.
  const [lignes] = useState(() => [...initiales].sort((a, b) => Number(b.requise) - Number(a.requise)))
  const [choix, setChoix] = useState<Record<string, Choix>>(() =>
    Object.fromEntries(initiales.map((l) => [l.cle, { coche: l.requise, nombre: String(l.nombre) }])),
  )
  const [format, setFormat] = useState<FormatEtiquette>(formatMemorise)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<unknown>(null)
  const aucuneRequise = lignes.every((l) => !l.requise)

  const items = lignes
    .filter((l) => choix[l.cle].coche && /^\d+$/.test(choix[l.cle].nombre) && Number(choix[l.cle].nombre) > 0)
    .map((l) => ({ lotId: l.lotId, nombre: Number(choix[l.cle].nombre) }))
  const total = items.reduce((s, i) => s + i.nombre, 0)

  const changer = (cle: string, c: Partial<Choix>) => setChoix((ancien) => ({ ...ancien, [cle]: { ...ancien[cle], ...c } }))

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
                const c = choix[l.cle]
                return (
                  <tr key={l.cle}>
                    <td>
                      <input
                        type="checkbox"
                        checked={c.coche}
                        onChange={(e) => changer(l.cle, { coche: e.target.checked })}
                        aria-label={t('etiquettes.imprimerLigne', { nom: l.produitNom, lot: l.numeroLot })}
                      />
                    </td>
                    <td>
                      <strong>{l.produitNom}</strong> {l.requise && <span className="muet">({t('etiquettes.requise')})</span>}
                    </td>
                    <td className="code">{l.numeroLot}</td>
                    <td>{formatDate(l.datePeremption)}</td>
                    <td className="fin">
                      <input
                        className="champ-nombre"
                        value={c.nombre}
                        onChange={(e) => changer(l.cle, { nombre: e.target.value, coche: true })}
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
