import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TiraDeLaJugada } from './TiraDeLaJugada'
import { DURACION_TIRA_MS } from '@/lib/en-vivo/transiciones'

afterEach(() => vi.useRealTimers())
const PUNTO = { id: 'm1', texto: 'Punto Senior · Ross gana 3&2 a Lamarca', color: 'var(--copa-b)' }

describe('TiraDeLaJugada', () => {
  it('sin jugadas no muestra nada', () => {
    render(<TiraDeLaJugada jugadas={[]} version={3} />)
    expect(screen.queryByTestId('tira-de-la-jugada')).toBeNull()
  })
  it('se muestra con su texto y se va sola a los 4,5 s', () => {
    vi.useFakeTimers()
    render(<TiraDeLaJugada jugadas={[PUNTO]} version={1} />)
    expect(screen.getByRole('status').textContent).toContain('Punto Senior · Ross gana 3&2 a Lamarca')
    act(() => { vi.advanceTimersByTime(DURACION_TIRA_MS + 10) })
    expect(screen.queryByTestId('tira-de-la-jugada')).toBeNull()
  })
  it('varias jugadas de la misma actualización van juntas', () => {
    render(<TiraDeLaJugada jugadas={[PUNTO, { id: 'm2', texto: 'Medio punto para cada uno · Pizarro y Navarro empatan', color: 'var(--trofeo)' }]} version={1} />)
    expect(screen.getByRole('status').children).toHaveLength(2)
  })
  it('otra respuesta con la misma versión no la repite', () => {
    vi.useFakeTimers()
    const r = render(<TiraDeLaJugada jugadas={[PUNTO]} version={1} />)
    act(() => { vi.advanceTimersByTime(DURACION_TIRA_MS + 10) })
    r.rerender(<TiraDeLaJugada jugadas={[PUNTO]} version={1} />)
    expect(screen.queryByTestId('tira-de-la-jugada')).toBeNull()
  })
})
