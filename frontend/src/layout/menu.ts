import type { Role } from '../auth/AuthContext'
import type { IconeNom } from '../components/Icone'

export type MenuItem = { cle: string; chemin: string; icone: IconeNom; roles?: Role[] }

export type MenuGroupe = { cle?: string; roles?: Role[]; items: MenuItem[] }

/** Menu latéral ; {@code cle} renvoie à la traduction « menu.<cle> ». */
export const MENU: MenuGroupe[] = [
  {
    items: [
      { cle: 'stock', chemin: '/stock', icone: 'stock' },
      { cle: 'achats', chemin: '/achats', icone: 'achat' },
      { cle: 'receptions', chemin: '/receptions', icone: 'reception' },
      { cle: 'produits', chemin: '/produits', icone: 'produit' },
      { cle: 'fournisseurs', chemin: '/fournisseurs', icone: 'fournisseur' },
      { cle: 'mouvements', chemin: '/mouvements', icone: 'mouvement' },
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
