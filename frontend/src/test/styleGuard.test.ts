import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..')
const THEME = join(SRC, 'theme', 'theme.css')

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    return statSync(chemin).isDirectory() ? fichiers(chemin) : [chemin]
  })
}

const sources = fichiers(SRC).filter(
  (f) => /\.(css|ts|tsx)$/.test(f) && f !== THEME && !/\.test\.tsx?$/.test(f),
)

function violations(extensions: RegExp, motifs: RegExp[]): string[] {
  return sources
    .filter((f) => extensions.test(f))
    .flatMap((f) => {
      const contenu = readFileSync(f, 'utf8')
      return motifs.filter((m) => m.test(contenu)).map((m) => `${relative(SRC, f).split(sep).join('/')} : ${m}`)
    })
}

describe('garde-fous de style', () => {
  it('aucune couleur hors theme.css', () => {
    expect(violations(/\.(css|ts|tsx)$/, [/#[0-9a-fA-F]{3,8}\b/, /\b(rgb|rgba|hsl|hsla|oklch)\(/])).toEqual([])
  })

  it('propriétés logiques uniquement', () => {
    expect(
      violations(/\.(css|tsx)$/, [
        /\b(margin|padding|border)-(left|right)\b/,
        /(^|[\s;{])(left|right)\s*:/m,
        /text-align:\s*(left|right)/,
        /float:\s*(left|right)/,
      ]),
    ).toEqual([])
  })

  it('theme.css définit toutes les variables', () => {
    const theme = readFileSync(THEME, 'utf8')
    const variables = [
      'color-primary', 'color-primary-hover', 'color-primary-soft', 'color-on-primary',
      'color-bg', 'color-surface', 'color-surface-muted', 'color-border',
      'color-text', 'color-text-muted',
      'color-success', 'color-success-soft', 'color-warning', 'color-warning-soft',
      'color-danger', 'color-danger-soft', 'color-info', 'color-info-soft',
      'color-sidebar-bg', 'color-sidebar-text', 'color-sidebar-active-bg', 'color-sidebar-active-text',
      'color-focus-ring',
    ]
    expect(variables.filter((v) => !theme.includes(`--${v}:`))).toEqual([])
  })
})
