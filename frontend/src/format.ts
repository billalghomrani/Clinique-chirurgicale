const montant = new Intl.NumberFormat('fr-DZ', { style: 'currency', currency: 'DZD', minimumFractionDigits: 2 })

/** Montant en dinars algériens, ex. « 1 200,00 DA ». */
export function formatMontant(n: number | string): string {
  return montant.format(typeof n === 'string' ? Number(n) : n)
}

/** Date ISO (aaaa-mm-jj) affichée en jj/mm/aaaa. */
export function formatDate(iso: string): string {
  const [annee, mois, jour] = iso.slice(0, 10).split('-')
  return `${jour}/${mois}/${annee}`
}

/** Date et heure ISO affichées en jj/mm/aaaa hh:mm (heure locale du poste). */
export function formatDateHeure(iso: string): string {
  const d = new Date(iso)
  const deux = (n: number) => String(n).padStart(2, '0')
  return `${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()} ${deux(d.getHours())}:${deux(d.getMinutes())}`
}

/** Nombre de jours calendaires entre aujourd'hui et la date ISO (négatif si elle est passée). */
export function joursAvant(iso: string, today: Date = new Date()): number {
  const [annee, mois, jour] = iso.slice(0, 10).split('-').map(Number)
  const cible = Date.UTC(annee, mois - 1, jour)
  const auj = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((cible - auj) / 86_400_000)
}

/** Date du jour au format ISO (aaaa-mm-jj), selon l'horloge du poste. */
export function aujourdhuiIso(today: Date = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, '0')
  return `${today.getFullYear()}-${deux(today.getMonth() + 1)}-${deux(today.getDate())}`
}

const nombre = new Intl.NumberFormat('fr-DZ')

/** Entier avec séparateur de milliers. */
export function formatNombre(n: number): string {
  return nombre.format(n)
}

const montantCourt = new Intl.NumberFormat('fr-DZ', { notation: 'compact', maximumFractionDigits: 1 })

/** Montant abrégé pour les graphiques et les chiffres clés, ex. « 1,2 M DA ». */
export function formatMontantCourt(n: number | string): string {
  return `${montantCourt.format(typeof n === 'string' ? Number(n) : n)} DA`
}

/** Pourcentage arrondi, ex. 0,875 → « 87,5 % ». */
export function formatPourcentage(ratio: number): string {
  return new Intl.NumberFormat('fr-DZ', { style: 'percent', maximumFractionDigits: 1 }).format(ratio)
}
