// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { StartModal } from './StartModal'
import type { EventoNuevo } from '../evento-nuevo'

const PRIMERO = { id: 't-ryder', slug: 'lb-ryder', name: 'Ryder', course_id: 'c1', date_start: '2026-12-10', hole_count: 9 as const }

function renderModal(props: Partial<React.ComponentProps<typeof StartModal>> = {}) {
  const handlers = {
    onStartFromScratch: vi.fn(),
    onStartFromTemplate: vi.fn(),
    onDuplicateFromTournament: vi.fn(),
    onResumeDraft: vi.fn(),
    onEmpezarEvento: vi.fn(),
    onEmpezarJuntoAlPrimero: vi.fn(),
    onSalirDelEvento: vi.fn(),
  }
  render(<StartModal recentTournaments={[]} existingDrafts={[]} creating={false} errorMsg={null} {...handlers} {...props} />)
  return handlers
}

describe('StartModal: Evento de dos formatos', () => {
  it('fuera de un evento ofrece la opción; pide el nombre y no deja seguir sin él', () => {
    const h = renderModal()
    fireEvent.click(screen.getByTestId('nuevo-evento-dos-formatos'))
    const seguir = screen.getByTestId('nuevo-evento-empezar') as HTMLButtonElement
    expect(seguir.disabled).toBe(true)
    fireEvent.change(screen.getByTestId('nuevo-evento-nombre'), { target: { value: '  LB  Open 2026 ' } })
    expect(seguir.disabled).toBe(false)
    fireEvent.click(seguir)
    expect(h.onEmpezarEvento).toHaveBeenCalledWith('LB Open 2026')
  })

  it('en el primero: el aviso «Torneo 1 de 2» con el nombre y la salida a un torneo suelto; sin la opción de evento', () => {
    const evento: EventoNuevo = { paso: 'primero', nombre: 'LB Open 2026' }
    const h = renderModal({ evento })
    expect(screen.getByText('Torneo 1 de 2')).toBeTruthy()
    expect(screen.getByText('LB Open 2026')).toBeTruthy()
    expect(screen.queryByTestId('nuevo-evento-dos-formatos')).toBeNull()
    expect(screen.queryByTestId('nuevo-evento-copiar-primero')).toBeNull()
    fireEvent.click(screen.getByText('Crear un torneo suelto'))
    expect(h.onSalirDelEvento).toHaveBeenCalled()
  })

  it('en el segundo: lo primero es «Misma cancha y fecha que «Ryder»»; desde cero sigue disponible', () => {
    const evento: EventoNuevo = { paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }
    const h = renderModal({ evento })
    expect(screen.getByText('Torneo 2 de 2')).toBeTruthy()
    fireEvent.click(screen.getByTestId('nuevo-evento-copiar-primero'))
    expect(h.onEmpezarJuntoAlPrimero).toHaveBeenCalled()
    expect(screen.getByTestId('nuevo-evento-copiar-primero').textContent).toBe('Misma cancha y fecha que «Ryder»')
    fireEvent.click(screen.getByText('+ Empezar desde cero'))
    expect(h.onStartFromScratch).toHaveBeenCalled()
  })
})
