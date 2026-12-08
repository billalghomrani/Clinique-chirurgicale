import { describe, expect, it } from 'vitest'
import { etatPeremption } from './peremption'

describe('etatPeremption', () => {
  const aujourdhui = new Date('2026-12-08')

  it('périmé la veille, utilisable le jour même', () => {
    expect(etatPeremption('2026-12-07', aujourdhui)).toBe('perime')
    expect(etatPeremption('2026-12-08', aujourdhui)).toBe('proche')
  })

  it('proche jusqu’à 90 jours, au-delà correct', () => {
    expect(etatPeremption('2027-03-01', aujourdhui)).toBe('proche')
    expect(etatPeremption('2027-03-08', aujourdhui)).toBe('proche')
    expect(etatPeremption('2027-03-09', aujourdhui)).toBe('ok')
    expect(etatPeremption('2027-06-30', aujourdhui)).toBe('ok')
  })

  it('sans date, pas d’état', () => {
    expect(etatPeremption(null, aujourdhui)).toBeNull()
  })
})
