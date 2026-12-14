import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Couleurs hexadécimales de theme.css, par nom de variable sans « --color- ». */
function couleurs(): Record<string, string> {
  const css = readFileSync(join(__dirname, 'theme.css'), 'utf8')
  const resultat: Record<string, string> = {}
  for (const [, nom, hex] of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)) {
    resultat[nom] = hex
  }
  return resultat
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Rapport de contraste WCAG 2.1 entre deux couleurs. */
function contraste(a: string, b: string): number {
  const [clair, sombre] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (clair + 0.05) / (sombre + 0.05)
}

const TEXTE = [
  ['text', 'surface'], ['text', 'bg'], ['text-muted', 'surface'], ['text-muted', 'surface-muted'],
  ['on-primary', 'primary'], ['on-primary', 'primary-hover'], ['primary', 'surface'], ['primary', 'primary-soft'],
  ['sidebar-text', 'sidebar-bg'], ['sidebar-active-text', 'sidebar-active-bg'],
  ['success', 'success-soft'], ['warning', 'warning-soft'], ['danger', 'danger-soft'], ['info', 'info-soft'],
]
const CONTOURS = [
  ['focus-ring', 'surface'], ['focus-ring', 'sidebar-bg'],
  ['chart-1', 'surface'], ['chart-2', 'surface'], ['chart-3', 'surface'], ['chart-4', 'surface'],
]

describe('contraste des couleurs (WCAG AA)', () => {
  const c = couleurs()

  it.each(TEXTE)('texte %s sur %s ≥ 4,5:1', (texte, fond) => {
    expect(c[texte], texte).toBeDefined()
    expect(c[fond], fond).toBeDefined()
    expect(contraste(c[texte], c[fond])).toBeGreaterThanOrEqual(4.5)
  })

  it.each(CONTOURS)('contour %s sur %s ≥ 3:1', (contour, fond) => {
    expect(contraste(c[contour], c[fond])).toBeGreaterThanOrEqual(3)
  })
})
