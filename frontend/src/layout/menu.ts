import { ROLES_CENTRAUX, type Role } from '../auth/AuthContext'
import type { IconeNom } from '../components/Icone'
import type { CompteursDto } from '../features/demandes/api'

/** {@code compteur} : nombre en attente affiché en pastille à côté de l'entrée. */
export type MenuItem = { cle: string; chemin: string; icone: IconeNom; roles?: Role[]; compteur?: keyof CompteursDto }

export type MenuGroupe = { cle?: string; roles?: Role[]; items: MenuItem[] }

/** Menu latéral ; {@code cle} renvoie à la traduction « menu.<cle> ». */
export const MENU: MenuGroupe[] = [
  {
    roles: ROLES_CENTRAUX,
    items: [
      { cle: 'tableauDeBord', chemin: '/tableau-de-bord', icone: 'tableau' },
      { cle: 'alertes', chemin: '/alertes', icone: 'alerte', compteur: 'alertes' },
      { cle: 'stock', chemin: '/stock', icone: 'stock' },
      { cle: 'stockPharmacies', chemin: '/stock-pharmacies', icone: 'matrice' },
      { cle: 'achats', chemin: '/achats', icone: 'achat' },
      { cle: 'receptions', chemin: '/receptions', icone: 'reception' },
      { cle: 'produits', chemin: '/produits', icone: 'produit' },
      { cle: 'fournisseurs', chemin: '/fournisseurs', icone: 'fournisseur' },
      { cle: 'mouvements', chemin: '/mouvements', icone: 'mouvement' },
      { cle: 'demandesPharmacies', chemin: '/demandes-pharmacies', icone: 'demande', compteur: 'aTraiter' },
      { cle: 'ecarts', chemin: '/ecarts', icone: 'ecart', compteur: 'ecarts' },
      { cle: 'sortiesPharmacies', chemin: '/sorties-pharmacies', icone: 'sortie' },
      { cle: 'retoursPharmacies', chemin: '/retours-pharmacies', icone: 'retour', compteur: 'retours' },
      { cle: 'quarantaine', chemin: '/quarantaine', icone: 'quarantaine' },
      { cle: 'inventaires', chemin: '/inventaires', icone: 'inventaire', compteur: 'inventaires' },
    ],
  },
  {
    roles: ['SATELLITE'],
    items: [
      { cle: 'tableauDeBord', chemin: '/tableau-de-bord', icone: 'tableau' },
      { cle: 'alertes', chemin: '/alertes', icone: 'alerte', compteur: 'alertes' },
      { cle: 'maPharmacie', chemin: '/ma-pharmacie', icone: 'pharmacie' },
      { cle: 'demandes', chemin: '/demandes', icone: 'demande' },
      { cle: 'sorties', chemin: '/sorties', icone: 'sortie' },
      { cle: 'retours', chemin: '/retours', icone: 'retour' },
      { cle: 'inventaires', chemin: '/inventaires', icone: 'inventaire', compteur: 'inventaires' },
      { cle: 'aReceptionner', chemin: '/a-receptionner', icone: 'transfert', compteur: 'aReceptionner' },
      { cle: 'mesMouvements', chemin: '/ma-pharmacie/mouvements', icone: 'mouvement' },
    ],
  },
  {
    cle: 'parametres',
    roles: ['ADMIN', 'PHARMACIEN'],
    items: [
      { cle: 'etablissement', chemin: '/parametres/etablissement', icone: 'etablissement', roles: ['ADMIN'] },
      { cle: 'services', chemin: '/parametres/services', icone: 'service', roles: ['ADMIN'] },
      { cle: 'categories', chemin: '/parametres/categories', icone: 'categorie', roles: ['ADMIN'] },
      { cle: 'personnel', chemin: '/parametres/personnel', icone: 'personnel' },
      { cle: 'seuils', chemin: '/parametres/seuils', icone: 'seuil' },
      { cle: 'utilisateurs', chemin: '/parametres/utilisateurs', icone: 'utilisateur', roles: ['ADMIN'] },
      { cle: 'audit', chemin: '/parametres/audit', icone: 'audit' },
    ],
  },
]

/** Les groupes et entrées du menu que ce rôle peut ouvrir. */
export function menuVisible(aRole: (...roles: Role[]) => boolean): MenuGroupe[] {
  return MENU.filter((g) => !g.roles || aRole(...g.roles))
    .map((g) => ({ ...g, items: g.items.filter((item) => !item.roles || aRole(...item.roles)) }))
    .filter((g) => g.items.length > 0)
}
