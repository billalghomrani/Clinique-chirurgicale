/** Pictogrammes au trait (couleur du texte courant). */
const TRACES = {
  stock: 'M3 7.5 12 3l9 4.5-9 4.5-9-4.5Z M3 7.5v9L12 21l9-4.5v-9 M12 12v9',
  reception: 'M12 3v11 M7.5 9.5 12 14l4.5-4.5 M4 15v5h16v-5',
  produit: 'M10.6 4.6a4.9 4.9 0 0 1 6.9 6.9l-6 6a4.9 4.9 0 0 1-6.9-6.9Z M7.6 7.6l6.9 6.9',
  fournisseur:
    'M2.5 6h11v10h-11Z M13.5 9.5h4l3 3V16h-7 M5 18.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0 M15.5 18.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
  mouvement: 'M4 8h15 M15 4l4 4-4 4 M20 16H5 M9 12l-4 4 4 4',
  service: 'M4 21V4h10v17 M14 9h6v12 M7.5 8h3 M7.5 12h3 M7.5 16h3 M2.5 21h19',
  categorie: 'M3 12.5V4h8.5L21 13.5 13.5 21Z M7.5 8h.01',
  utilisateur: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M4 21a8 8 0 0 1 16 0',
  deconnexion: 'M14 4h5v16h-5 M10 8l-4 4 4 4 M6 12h10',
  imprimer: 'M6 9V3h12v6 M6 18H4v-8h16v8h-2 M6 14h12v7H6Z',
  scan: 'M3 7V3h4 M17 3h4v4 M21 17v4h-4 M7 21H3v-4 M7 8v8 M10 8v8 M13 8v8 M17 8v8',
  plus: 'M12 5v14 M5 12h14',
  recherche: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M20 20l-4-4',
} as const

export type IconeNom = keyof typeof TRACES

export default function Icone({ nom, className }: { nom: IconeNom; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={TRACES[nom]} />
    </svg>
  )
}

/** Marque de l'application : croix de pharmacie dans un carré arrondi. */
export function Marque({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="7" fill="currentColor" opacity="0.18" />
      <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6Z" fill="currentColor" />
    </svg>
  )
}
