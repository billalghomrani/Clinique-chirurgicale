import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState } from 'react'
import { describe, expect, it } from 'vitest'
import Modal from './Modal'

function Ecran() {
  const [ouvert, setOuvert] = useState(false)
  return (
    <>
      <input aria-label="origine" onKeyDown={(e) => e.key === 'Enter' && setOuvert(true)} />
      {ouvert && (
        <Modal open titre="Recherche" onClose={() => setOuvert(false)}>
          <input aria-label="recherche" autoFocus />
        </Modal>
      )}
    </>
  )
}

describe('Modal', () => {
  it('laisse le focus au champ autoFocus puis le rend au champ d’origine', async () => {
    // Comme l'application : en mode strict, les effets s'exécutent deux fois au montage.
    render(
      <StrictMode>
        <Ecran />
      </StrictMode>,
    )
    const user = userEvent.setup()
    const origine = screen.getByLabelText('origine')

    await user.click(origine)
    await user.keyboard('{Enter}')
    expect(screen.getByLabelText('recherche')).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(origine).toHaveFocus()
  })
})
