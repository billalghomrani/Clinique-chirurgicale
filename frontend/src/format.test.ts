import { describe, expect, it } from 'vitest'
import { formatDate, formatMontant, joursAvant } from './format'

describe('format', () => {
  it('date au format jj/mm/aaaa', () => {
    expect(formatDate('2027-06-30')).toBe('30/06/2027')
  })

  it('montant en dinars', () => {
    const texte = formatMontant(1200).replace(/\s/g, ' ')
    expect(texte).toContain('1 200,00')
    expect(texte).toContain('DA')
    expect(formatMontant('37.5').replace(/\s/g, ' ')).toContain('37,50')
  })

  it('jours restants avant une date', () => {
    expect(joursAvant('2026-12-31', new Date('2026-12-08'))).toBe(23)
    expect(joursAvant('2026-12-08', new Date('2026-12-08T22:30:00'))).toBe(0)
    expect(joursAvant('2026-12-01', new Date('2026-12-08'))).toBe(-7)
  })
})
