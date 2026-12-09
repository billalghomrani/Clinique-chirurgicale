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
      { cle: 'stock', chemin: '/stock', icone: 'stock' },
      { cle: 'achats', chemin: '/achats', icone: 'achat' },
      { cle: 'receptions', chemin: '/receptions', icone: 'reception' },
      { cle: 'produits', chemin: '/produits', icone: 'produit' },
      { cle: 'fournisseurs', chemin: '/fournisseurs', icone: 'fournisseur' },
      { cle: 'mouvements', chemin: '/mouvements', icone: 'mouvement' },
      { cle: 'demandesPharmacies', chemin: '/demandes-pharmacies', icone: 'demande', compteur: 'aTraiter' },
      { cle: 'ecarts', chemin: '/ecarts', icone: 'ecart', compteur: 'ecarts' },
    ],
  },
  {
    roles: ['SATELLITE'],
    items: [
      { cle: 'maPharmacie', chemin: '/ma-pharmacie', icone: 'pharmacie' },
      { cle: 'demandes', chemin: '/demandes', icone: 'demande' },
      { cle: 'aReceptionner', chemin: '/a-receptionner', icone: 'transfert', compteur: 'aReceptionner' },
      { cle: 'mesMouvements', chemin: '/ma-pharmacie/mouvements', icone: 'mouvement' },
    ],
  },
  {
    cle: 'parametres',
    roles: ['ADMIN'],
    items: [
      { cle: 'etablissement', chemin: '/parametres/etablissement', icone: 'etablissement' },
      { cle: 'services', chemin: '/parametres/services', icone: 'service' },
      { cle: 'categories', chemin: '/parametres/categories', icone: 'categorie' },
      { cle: 'utilisateurs', chemin: '/parametres/utilisateurs', icone: 'utilisateur' },
    ],
  },
]
