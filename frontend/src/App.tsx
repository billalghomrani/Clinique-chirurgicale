import { QueryClientProvider } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { queryClient } from './api/queryClient'

export default function App() {
  const { t } = useTranslation()
  return (
    <QueryClientProvider client={queryClient}>
      <h1>{t('app.nom')}</h1>
    </QueryClientProvider>
  )
}
