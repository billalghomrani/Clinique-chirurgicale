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
import FournisseursPage from './features/fournisseurs/FournisseursPage'
import CategoriesPage from './features/parametres/CategoriesPage'
import ProduitDetailPage from './features/produits/ProduitDetailPage'
import ProduitNouveauPage from './features/produits/ProduitNouveauPage'
import ProduitsPage from './features/produits/ProduitsPage'
import NouvelleReceptionPage from './features/receptions/NouvelleReceptionPage'
import ServicesPage from './features/parametres/ServicesPage'
import UtilisateursPage from './features/parametres/UtilisateursPage'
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
                <Route path="receptions/nouvelle" element={<NouvelleReceptionPage />} />
                <Route path="receptions/:id" element={bientot('menu.receptions')} />
                <Route path="produits" element={<ProduitsPage />} />
                <Route path="produits/nouveau" element={<ProduitNouveauPage />} />
                <Route path="produits/:id" element={<ProduitDetailPage />} />
                <Route path="fournisseurs" element={<FournisseursPage />} />
                <Route path="parametres/services" element={<ServicesPage />} />
                <Route path="parametres/categories" element={<CategoriesPage />} />
                <Route path="parametres/utilisateurs" element={<UtilisateursPage />} />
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
