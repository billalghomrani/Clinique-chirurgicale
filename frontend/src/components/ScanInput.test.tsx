import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ScanInput from './ScanInput'

function afficher(garderFocus = false) {
  const onScan = vi.fn()
  render(
    <>
      <ScanInput onScan={onScan} garderFocus={garderFocus} />
      <p>zone neutre</p>
      <input aria-label="autre champ" />
    </>,
  )
  return { onScan, champ: screen.getByRole('textbox', { name: 'Lecture de code-barres' }) }
}

describe('ScanInput', () => {
  it('transmet la valeur sur Entrée puis vide le champ', async () => {
    const { onScan, champ } = afficher()
    await userEvent.type(champ, 'ABC{Enter}')
    expect(onScan).toHaveBeenCalledWith('ABC')
    expect(champ).toHaveValue('')
  })

  it('Ctrl+] insère le séparateur GS (FNC1) à sa place', async () => {
    const { onScan, champ } = afficher()
    const user = userEvent.setup()
    await user.type(champ, '010345312000001110ABC')
    await user.keyboard('{Control>}]{/Control}')
    await user.type(champ, '17271231{Enter}')
    expect(onScan).toHaveBeenCalledWith('010345312000001110ABC\u001D17271231')
  })

  it('ignore Entrée sur un champ vide ou blanc', async () => {
    const { onScan, champ } = afficher()
    await userEvent.type(champ, '{Enter}   {Enter}')
    expect(onScan).not.toHaveBeenCalled()
  })

  it('retire les espaces autour', async () => {
    const { onScan, champ } = afficher()
    await userEvent.type(champ, '  4006381333931 {Enter}')
    expect(onScan).toHaveBeenCalledWith('4006381333931')
  })

  it('avec garderFocus, prend le focus dès l’affichage pour le premier scan', () => {
    expect(afficher(true).champ).toHaveFocus()
  })

  it('garde le focus après un clic hors des champs', async () => {
    const { champ } = afficher(true)
    const user = userEvent.setup()
    await user.click(champ)
    await user.click(screen.getByText('zone neutre'))
    await vi.waitFor(() => expect(champ).toHaveFocus())
  })

  it('laisse le focus partir vers un autre champ', async () => {
    afficher(true)
    const user = userEvent.setup()
    await user.click(screen.getByRole('textbox', { name: 'autre champ' }))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByRole('textbox', { name: 'autre champ' })).toHaveFocus()
  })
})
