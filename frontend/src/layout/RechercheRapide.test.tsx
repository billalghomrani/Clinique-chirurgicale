import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { rendre } from '../test/rendu'
import { initiales } from './initiales'
import RechercheRapide from './RechercheRapide'

function Ecran() {
  const lieu = useLocation()
  return (
    <>
      <RechercheRapide />
      <p data-testid="adresse">{lieu.pathname}</p>
    </>
  )
}

describe('RechercheRapide', () => {
  it('ouvre un écran au clavier, sans accents ni majuscules à respecter', async () => {
    rendre(<Ecran />, { role: 'PHARMACIEN', route: '/stock' })
    const user = userEvent.setup()
    await user.keyboard('{Control>}k{/Control}')
    const champ = await screen.findByRole('combobox', { name: 'Nom de l’écran' })
    await user.type(champ, 'recep')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Réceptions'])
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('adresse')).toHaveTextContent('/receptions')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('ne propose que les écrans du rôle', async () => {
    rendre(<Ecran />, { role: 'SATELLITE', route: '/ma-pharmacie' })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Aller à/ }))
    await user.type(await screen.findByRole('combobox'), 'utilisateurs')
    expect(screen.getByText('Aucun écran ne porte ce nom.')).toBeInTheDocument()
    await user.clear(screen.getByRole('combobox'))
    await user.type(screen.getByRole('combobox'), 'demandes')
    await user.keyboard('{ArrowDown}{ArrowUp}{Enter}')
    expect(screen.getByTestId('adresse')).toHaveTextContent('/demandes')
  })
})

describe('initiales', () => {
  it('prend la première lettre du prénom et du nom', () => {
    expect(initiales('Amina Benali')).toBe('AB')
    expect(initiales('  Karim  Ould Ali ')).toBe('KA')
    expect(initiales('admin')).toBe('AD')
  })
})
