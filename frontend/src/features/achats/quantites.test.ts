import i18n from 'i18next'
import { describe, expect, it } from 'vitest'
import { quantiteLisible } from './quantites'

const t = i18n.t.bind(i18n)

describe('quantiteLisible', () => {
  it('boîtes et reste en unités', () => {
    expect(quantiteLisible(t, 250, 100, 'pièce')).toBe('2 boîtes + 50 pièces')
  })

  it('une boîte pile', () => {
    expect(quantiteLisible(t, 100, 100, 'pièce')).toBe('1 boîte')
  })

  it('moins d’une boîte : unités seules, sans pluriel pour une abréviation', () => {
    expect(quantiteLisible(t, 5, 100, 'ml')).toBe('5 ml')
    expect(quantiteLisible(t, 1, 10, 'comprimé')).toBe('1 comprimé')
  })

  it('produit vendu à l’unité : jamais de boîtes', () => {
    expect(quantiteLisible(t, 3, 1, 'flacon')).toBe('3 flacons')
  })
})
