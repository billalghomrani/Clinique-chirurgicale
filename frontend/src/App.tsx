import { QueryClientProvider } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { queryClient } from './api/queryClient'
import { AuthProvider } from './auth/AuthContext'
import LoginPage from './auth/LoginPage'
import RequireAuth from './auth/RequireAuth'
import './components/components.css'
import { ToastProvider } from './components/Toast'
import AppLayout from './layout/AppLayout'
import PageEnConstruction from './pages/PageEnConstruction'

export default function App() {
  const { t } = useTranslation()
  const bientot = (cle: string) => <PageEnConstruction titre={t(cle)} />

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/connexion" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppLayout />}>
                <Route index element={<Navigate to="/stock" replace />} />
                <Route path="stock" element={bientot('menu.stock')} />
                <Route path="stock/produits/:id" element={bientot('menu.stock')} />
                <Route path="mouvements" element={bientot('menu.mouvements')} />
                <Route path="receptions" element={bientot('menu.receptions')} />
                <Route path="receptions/nouvelle" element={bientot('menu.receptions')} />
                <Route path="receptions/:id" element={bientot('menu.receptions')} />
                <Route path="produits" element={bientot('menu.produits')} />
                <Route path="produits/nouveau" element={bientot('menu.produits')} />
                <Route path="produits/:id" element={bientot('menu.produits')} />
                <Route path="fournisseurs" element={bientot('menu.fournisseurs')} />
                <Route path="parametres/services" element={bientot('menu.services')} />
                <Route path="parametres/categories" element={bientot('menu.categories')} />
                <Route path="parametres/utilisateurs" element={bientot('menu.utilisateurs')} />
                <Route path="*" element={bientot('commun.pageIntrouvable')} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
