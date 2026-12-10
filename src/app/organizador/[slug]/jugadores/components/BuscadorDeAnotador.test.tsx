// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { COPY_JUEGA_EN_OTRA_SALIDA } from '@/golf/torneo/salidas'

vi.mock('../hooks/useProfileSearch', () => ({
  useProfileSearch: () => ({
    search: 'rodrigo', setSearch: vi.fn(), searching: false, failed: false, showResults: true, setShowResults: vi.fn(),
    results: [
      { id: 'u-padre', name: 'Rodrigo Ossandón', email: null },
      { id: 'u-hijo', name: 'Rodrigo Vial', email: null },
      { id: 'u-otro', name: 'Rodrigo Pérez', email: null },
    ],
  }),
}))

import { BuscadorDeAnotador } from './BuscadorDeAnotador'

describe('BuscadorDeAnotador', () => {
  it('juega en otra salida: no se elige; homónimo de un inscrito sin cuenta: se avisa y se puede «Elegir igual»', () => {
    const onElegir = vi.fn()
    render(
      <BuscadorDeAnotador
        grupo="Match 1"
        motivoParaNoElegir={(p) => (p.id === 'u-otro' ? COPY_JUEGA_EN_OTRA_SALIDA : p.id === 'u-hijo' ? '¿Es Rodrigo Vial? Juega en Match 3' : null)}
        onElegir={onElegir}
        onCancelar={vi.fn()}
      />,
    )
    const filas = screen.getAllByRole('listitem')
    expect(filas[0].textContent).toContain('Elegir')
    expect(filas[1].textContent).toContain('¿Es Rodrigo Vial? Juega en Match 3')
    expect(filas[2].textContent).toContain(COPY_JUEGA_EN_OTRA_SALIDA)
    expect(filas[2].querySelector('button')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Elegir igual' }))
    expect(onElegir).toHaveBeenCalledWith({ id: 'u-hijo', name: 'Rodrigo Vial' })
  })
})
