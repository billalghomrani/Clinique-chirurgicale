/** Pictogrammes au trait (couleur du texte courant). */
const TRACES = {
  menu: 'M4 6.5h16 M4 12h16 M4 17.5h16',
  cloche: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z M10 20.5a2 2 0 0 0 4 0',
  aller: 'M4 12h14 M13 6.5 18.5 12 13 17.5',
  tableau: 'M3.5 3.5h7v9h-7Z M13.5 3.5h7v5h-7Z M13.5 11.5h7v9h-7Z M3.5 15.5h7v5h-7Z',
  alerte: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2.5h-15Z M10 21h4',
  audit: 'M6 3h8.5L19 7.5V21H6Z M14 3v5h5 M9 12.5l1.8 1.8 3.7-3.8 M9 17.5h7',
  seuil: 'M4 20V4 M4 20h16 M7 15l4-5 3 3 5-6 M15 7h4v4',
  matrice: 'M3.5 4h17v16h-17Z M3.5 9.5h17 M3.5 15h17 M9.5 4v16 M15 4v16',
  stock: 'M3 7.5 12 3l9 4.5-9 4.5-9-4.5Z M3 7.5v9L12 21l9-4.5v-9 M12 12v9',
  achat: 'M8 4H5v17h14V4h-3 M8 3h8v3H8Z M8.5 11h7 M8.5 15h7 M8.5 19h4',
  reception: 'M12 3v11 M7.5 9.5 12 14l4.5-4.5 M4 15v5h16v-5',
  produit: 'M10.6 4.6a4.9 4.9 0 0 1 6.9 6.9l-6 6a4.9 4.9 0 0 1-6.9-6.9Z M7.6 7.6l6.9 6.9',
  fournisseur:
    'M2.5 6h11v10h-11Z M13.5 9.5h4l3 3V16h-7 M5 18.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0 M15.5 18.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
  mouvement: 'M4 8h15 M15 4l4 4-4 4 M20 16H5 M9 12l-4 4 4 4',
  etablissement: 'M3 21h18 M5 21V8l7-4 7 4v13 M10 21v-5h4v5 M12 7.5v4 M10 9.5h4',
  service: 'M4 21V4h10v17 M14 9h6v12 M7.5 8h3 M7.5 12h3 M7.5 16h3 M2.5 21h19',
  categorie: 'M3 12.5V4h8.5L21 13.5 13.5 21Z M7.5 8h.01',
  utilisateur: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M4 21a8 8 0 0 1 16 0',
  deconnexion: 'M14 4h5v16h-5 M10 8l-4 4 4 4 M6 12h10',
  imprimer: 'M6 9V3h12v6 M6 18H4v-8h16v8h-2 M6 14h12v7H6Z',
  scan: 'M3 7V3h4 M17 3h4v4 M21 17v4h-4 M7 21H3v-4 M7 8v8 M10 8v8 M13 8v8 M17 8v8',
  plus: 'M12 5v14 M5 12h14',
  sortie: 'M14 4h5v16h-5 M4 12h11 M11 8l4 4-4 4',
  retour: 'M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  inventaire: 'M9 4H6v17h12V4h-3 M9 3h6v3H9Z M8.5 13.5l2.5 2.5 4.5-4.5',
  quarantaine: 'M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6l8-3Z M9 12h6',
  personnel: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M2.5 20a6.5 6.5 0 0 1 13 0 M16.5 4.5a3.5 3.5 0 0 1 0 6.5 M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
  recherche: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M20 20l-4-4',
  demande: 'M9 4H6v17h12V4h-3 M9 3h6v3H9Z M12 10v6 M9 13h6',
  ecart: 'M12 3 2.5 20h19Z M12 9.5v4.5 M12 17h.01',
  pharmacie: 'M4 21V7h16v14 M2.5 21h19 M3 7l2-4h14l2 4 M12 10v7 M8.5 13.5h7',
  transfert: 'M2.5 6h11v10h-11Z M13.5 9.5h4l3 3V16h-7 M5 18.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0 M15.5 18.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0 M5.5 11h5 M8.5 9l2 2-2 2',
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

