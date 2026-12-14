import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { queryClient } from './api/queryClient'
import { AuthProvider, ROLES_CENTRAUX } from './auth/AuthContext'
import LoginPage from './auth/LoginPage'
import RequireAuth from './auth/RequireAuth'
import RequireRole, { Accueil } from './auth/RequireRole'
import './components/components.css'
import { ToastProvider } from './components/Toast'
import AppLayout from './layout/AppLayout'
import MaPharmaciePage from './features/ma-pharmacie/MaPharmaciePage'
import MesMouvementsPage from './features/ma-pharmacie/MesMouvementsPage'
import DemandeEditeur from './features/demandes/DemandeEditeur'
import DemandeSatellitePage from './features/demandes/DemandeSatellitePage'
import MesDemandesPage from './features/demandes/MesDemandesPage'
import DemandeCentralePage from './features/demandes/DemandeCentralePage'
import PreparationPage from './features/demandes/PreparationPage'
import EcartsPage from './features/demandes/EcartsPage'
import ReceptionEnvoiPage from './features/demandes/ReceptionEnvoiPage'
import AReceptionnerPage from './features/demandes/AReceptionnerPage'
import DemandesPharmaciesPage from './features/demandes/DemandesPharmaciesPage'
import BonPage from './features/achats/BonPage'
import ChoixFournisseurPage from './features/achats/ChoixFournisseurPage'
import BonEditeur from './features/achats/BonEditeur'
import BonsPage from './features/achats/BonsPage'
import FournisseurDetailPage from './features/fournisseurs/FournisseurDetailPage'
import FournisseursPage from './features/fournisseurs/FournisseursPage'
import CategoriesPage from './features/parametres/CategoriesPage'
import EtablissementPage from './features/parametres/EtablissementPage'
import ProduitDetailPage from './features/produits/ProduitDetailPage'
import ProduitNouveauPage from './features/produits/ProduitNouveauPage'
import ProduitsPage from './features/produits/ProduitsPage'
import NouvelleReceptionPage from './features/receptions/NouvelleReceptionPage'
import ReceptionDetailPage from './features/receptions/ReceptionDetailPage'
import ReceptionsPage from './features/receptions/ReceptionsPage'
import MouvementsPage from './features/stock/MouvementsPage'
import StockPage from './features/stock/StockPage'
import StockProduitPage from './features/stock/StockProduitPage'
import ServicesPage from './features/parametres/ServicesPage'
import UtilisateursPage from './features/parametres/UtilisateursPage'
import PageIntrouvable from './pages/PageIntrouvable'
import PersonnelPage from './features/parametres/PersonnelPage'
import SortieDetailPage from './features/sorties/SortieDetailPage'
import SortieEditeur from './features/sorties/SortieEditeur'
import SortiesPage from './features/sorties/SortiesPage'
import QuarantainePage from './features/quarantaine/QuarantainePage'
import InventaireDetailPage from './features/inventaires/InventaireDetailPage'
import InventairesPage from './features/inventaires/InventairesPage'
import RetourDetailPage from './features/retours/RetourDetailPage'
import RetourEditeur from './features/retours/RetourEditeur'
import RetoursPage from './features/retours/RetoursPage'
import TableauDeBordPage from './features/tableau-de-bord/TableauDeBordPage'
import AlertesPage from './features/alertes/AlertesPage'
import MatriceStockPage from './features/stock/MatriceStockPage'
import SeuilsPage from './features/parametres/SeuilsPage'
import JournalAuditPage from './features/audit/JournalAuditPage'

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/connexion" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppLayout />}>
                <Route index element={<Accueil />} />
                <Route element={<RequireRole roles={ROLES_CENTRAUX} redirection="/ma-pharmacie" />}>
                  <Route path="stock" element={<StockPage />} />
                  <Route path="stock/produits/:id" element={<StockProduitPage />} />
                  <Route path="stock-pharmacies" element={<MatriceStockPage />} />
                  <Route path="mouvements" element={<MouvementsPage />} />
                  <Route path="achats" element={<BonsPage />} />
                  <Route path="achats/nouveau" element={<BonEditeur />} />
                  <Route path="achats/:id" element={<BonPage />} />
                  <Route path="achats/:id/fournisseur" element={<ChoixFournisseurPage />} />
                  <Route path="receptions" element={<ReceptionsPage />} />
                  <Route path="receptions/nouvelle" element={<NouvelleReceptionPage />} />
                  <Route path="receptions/:id" element={<ReceptionDetailPage />} />
                  <Route path="produits" element={<ProduitsPage />} />
                  <Route path="produits/nouveau" element={<ProduitNouveauPage />} />
                  <Route path="produits/:id" element={<ProduitDetailPage />} />
                  <Route path="fournisseurs" element={<FournisseursPage />} />
                  <Route path="fournisseurs/:id" element={<FournisseurDetailPage />} />
                  <Route path="demandes-pharmacies" element={<DemandesPharmaciesPage />} />
                  <Route path="demandes-pharmacies/:id" element={<DemandeCentralePage />} />
                  <Route path="demandes-pharmacies/:id/preparation" element={<PreparationPage />} />
                  <Route path="ecarts" element={<EcartsPage />} />
                  <Route path="parametres/etablissement" element={<EtablissementPage />} />
                  <Route path="parametres/services" element={<ServicesPage />} />
                  <Route path="parametres/categories" element={<CategoriesPage />} />
                  <Route path="parametres/utilisateurs" element={<UtilisateursPage />} />
                  <Route path="parametres/personnel" element={<PersonnelPage />} />
                  <Route element={<RequireRole roles={['ADMIN', 'PHARMACIEN']} redirection="/" />}>
                    <Route path="parametres/seuils" element={<SeuilsPage />} />
                    <Route path="parametres/audit" element={<JournalAuditPage />} />
                  </Route>
                  <Route path="sorties-pharmacies" element={<SortiesPage />} />
                  <Route path="sorties-pharmacies/:id" element={<SortieDetailPage />} />
                  <Route path="retours-pharmacies" element={<RetoursPage />} />
                  <Route path="retours-pharmacies/:id" element={<RetourDetailPage />} />
                  <Route path="quarantaine" element={<QuarantainePage />} />
                </Route>
                <Route element={<RequireRole roles={['SATELLITE']} redirection="/" />}>
                  <Route path="ma-pharmacie" element={<MaPharmaciePage />} />
                  <Route path="ma-pharmacie/mouvements" element={<MesMouvementsPage />} />
                  <Route path="demandes" element={<MesDemandesPage />} />
                  <Route path="demandes/nouvelle" element={<DemandeEditeur />} />
                  <Route path="demandes/:id" element={<DemandeSatellitePage />} />
                  <Route path="sorties" element={<SortiesPage />} />
                  <Route path="sorties/nouvelle" element={<SortieEditeur />} />
                  <Route path="sorties/:id" element={<SortieDetailPage />} />
                  <Route path="retours" element={<RetoursPage />} />
                  <Route path="retours/nouveau" element={<RetourEditeur />} />
                  <Route path="retours/:id" element={<RetourDetailPage />} />
                  <Route path="a-receptionner" element={<AReceptionnerPage />} />
                  <Route path="a-receptionner/:id" element={<ReceptionEnvoiPage />} />
                </Route>
                <Route path="tableau-de-bord" element={<TableauDeBordPage />} />
                <Route path="alertes" element={<AlertesPage />} />
                <Route path="inventaires" element={<InventairesPage />} />
                <Route path="inventaires/:id" element={<InventaireDetailPage />} />
                <Route path="*" element={<PageIntrouvable />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
