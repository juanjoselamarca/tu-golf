/**
 * «Hoy juegas» del Inicio: nada sin entradas (anónimo, o sin torneo hoy) y, con entradas, el nombre, el detalle y un
 * botón al link que decide la regla.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import HoyJuegas from './HoyJuegas'
import type { EntradaDeHoy } from '@/golf/torneo/hoy-juegas'

let entradas: EntradaDeHoy[] = []
vi.mock('@/hooks/useHoyJuegas', () => ({ useHoyJuegas: () => entradas }))
vi.mock('next/link', () => ({
  default: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => (
    <a href={href} className={className}>{children}</a>
  ),
}))

function entrada(over: Partial<EntradaDeHoy> = {}): EntradaDeHoy {
  return {
    clave: 'evento:lb-open-2026', nombre: 'LB Open 2026', href: '/evento/lb-open-2026',
    etiqueta: 'Ver el evento', enJuego: false, salida: null, ...over,
  }
}

describe('HoyJuegas', () => {
  beforeEach(() => { entradas = [] })

  it('sin entradas no pinta nada (ni un contenedor vacío)', () => {
    const { container } = render(<HoyJuegas />)
    expect(container.innerHTML).toBe('')
  })

  it('evento: nombre y botón «Ver el evento →» a su portada', () => {
    entradas = [entrada()]
    const { getByRole, getByText } = render(<HoyJuegas />)
    expect(getByRole('region', { name: 'Hoy juegas' })).toBeTruthy()
    expect(getByText('LB Open 2026')).toBeTruthy()
    const link = getByRole('link')
    expect(link.getAttribute('href')).toBe('/evento/lb-open-2026')
    expect(link.textContent).toBe('Ver el evento→')
  })

  it('sin empezar, con su grupo: «Tu salida HH:MM» en hora de Chile', () => {
    entradas = [entrada({ salida: { hora: '2026-12-12T13:40:00Z', propia: true } })]
    const { getByText } = render(<HoyJuegas />)
    expect(getByText('Tu salida 10:40')).toBeTruthy()
  })

  it('sin empezar y sin grupo asignado: «Primera salida HH:MM» del torneo', () => {
    entradas = [entrada({ salida: { hora: '2026-12-12T11:30:00Z', propia: false } })]
    const { getByText } = render(<HoyJuegas />)
    expect(getByText('Primera salida 08:30')).toBeTruthy()
  })

  it('en juego: «En juego» (no la hora)', () => {
    entradas = [entrada({ enJuego: true, salida: { hora: '2026-12-12T11:30:00Z', propia: true } })]
    const { getByText, queryByText } = render(<HoyJuegas />)
    expect(getByText('En juego')).toBeTruthy()
    expect(queryByText(/salida/)).toBeNull()
  })

  it('sin hora ni juego: solo el nombre, sin línea de detalle', () => {
    entradas = [entrada()]
    const { container } = render(<HoyJuegas />)
    expect(container.querySelector('.hoy-detalle')).toBeNull()
  })

  it('varias entradas: un botón por entrada', () => {
    entradas = [entrada(), entrada({ clave: 'torneo:copa', nombre: 'Copa', href: '/torneo/copa', etiqueta: 'Ver el torneo' })]
    const { getAllByRole } = render(<HoyJuegas />)
    expect(getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(['/evento/lb-open-2026', '/torneo/copa'])
  })
})
