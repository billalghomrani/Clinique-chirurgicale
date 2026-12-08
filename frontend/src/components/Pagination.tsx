import { useTranslation } from 'react-i18next'
import { formatNombre } from '../format'
import Button from './Button'

type Props = { page: number; total: number; size: number; onPage: (page: number) => void }

/** Pagination : {@code page} commence à 0, comme l'API. */
export default function Pagination({ page, total, size, onPage }: Props) {
  const { t } = useTranslation()
  if (total <= size) return null
  const pages = Math.ceil(total / size)
  const debut = page * size + 1
  const fin = Math.min(total, (page + 1) * size)
  return (
    <nav className="pagination" aria-label={t('pagination.label')}>
      <p>{t('pagination.resume', { debut: formatNombre(debut), fin: formatNombre(fin), total: formatNombre(total) })}</p>
      <div className="pagination-boutons">
        <Button taille="petite" onClick={() => onPage(page - 1)} disabled={page === 0}>
          {t('pagination.precedente')}
        </Button>
        <Button taille="petite" onClick={() => onPage(page + 1)} disabled={page >= pages - 1}>
          {t('pagination.suivante')}
        </Button>
      </div>
    </nav>
  )
}
