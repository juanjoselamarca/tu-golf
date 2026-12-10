import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CapitanesDeLaCopaVista, COPY_CAPITANES } from './CapitanesDeLaCopaSection'
import type { CapitanesDeLaCopa } from '../hooks/useCapitanesDeLaCopa'

const capitanes = (extra: Partial<CapitanesDeLaCopa> = {}): CapitanesDeLaCopa => ({
  cargando: false, disponible: true, guardando: false, error: null, reintentar: vi.fn(), designar: vi.fn(),
  equipos: [
    { id: 'j', nombre: 'Team Junior', capitanId: null, jugadores: [{ id: 'p1', nombre: 'Ana Pérez' }] },
    { id: 's', nombre: 'Team Senior', capitanId: 'p2', jugadores: [{ id: 'p2', nombre: 'Beto Ross' }, { id: 'p3', nombre: 'Caro Ruiz' }] },
  ],
  ...extra,
})

describe('CapitanesDeLaCopaVista', () => {
  it('un selector por equipo (≥44 px) con su capitán; la C solo en el equipo que lo tiene', () => {
    render(<CapitanesDeLaCopaVista capitanes={capitanes()} />)
    expect(screen.getByText(COPY_CAPITANES.ayuda)).toBeTruthy()
    const junior = screen.getByLabelText('Team Junior') as HTMLSelectElement
    const senior = screen.getByLabelText(/Team Senior/) as HTMLSelectElement
    expect(junior.value).toBe('')
    expect(senior.value).toBe('p2')
    expect(parseFloat(senior.style.minHeight)).toBeGreaterThanOrEqual(44)
    expect(screen.getAllByTestId('marca-de-capitan')).toHaveLength(1)
  })

  it('elegir un jugador lo designa; «Sin capitán» lo quita', () => {
    const c = capitanes()
    render(<CapitanesDeLaCopaVista capitanes={c} />)
    fireEvent.change(screen.getByLabelText('Team Junior'), { target: { value: 'p1' } })
    fireEvent.change(screen.getByLabelText(/Team Senior/), { target: { value: '' } })
    expect(c.designar).toHaveBeenNthCalledWith(1, 'j', 'p1')
    expect(c.designar).toHaveBeenNthCalledWith(2, 's', null)
  })

  it('sin la migración: deshabilitado con el aviso', () => {
    render(<CapitanesDeLaCopaVista capitanes={capitanes({ disponible: false })} />)
    expect(screen.getByText(COPY_CAPITANES.noDisponible)).toBeTruthy()
    expect((screen.getByLabelText('Team Junior') as HTMLSelectElement).disabled).toBe(true)
  })

  it('error al leer sin equipos: mensaje y «Reintentar»', () => {
    const c = capitanes({ equipos: [], error: 'No se pudieron leer los capitanes.' })
    render(<CapitanesDeLaCopaVista capitanes={c} />)
    expect(screen.getByRole('alert').textContent).toBe('No se pudieron leer los capitanes.')
    fireEvent.click(screen.getByRole('button', { name: COPY_CAPITANES.reintentar }))
    expect(c.reintentar).toHaveBeenCalledTimes(1)
  })

  it('cargando: nada', () => {
    const { container } = render(<CapitanesDeLaCopaVista capitanes={capitanes({ cargando: true })} />)
    expect(container.textContent).toBe('')
  })
})
