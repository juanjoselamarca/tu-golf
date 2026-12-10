import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SharedBallTeamCard } from './SharedBallTeamCard'
import { HoyoQueNoSeJuega } from './MarcasDelNumeroDelHoyo'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'

afterEach(cleanup)

const theme = new Proxy({}, { get: () => '#000' }) as ScorerTheme
const equipo = (scores: Record<string, number>) => ({ id: 'e1', nombre: 'Los Lamarca', scores, jugadorNombres: ['Padre', 'Hijo'], handicap_equipo: null } as unknown as EquipoDelScorer)
const tarjeta = (scores: Record<string, number>, extra: Partial<Parameters<typeof SharedBallTeamCard>[0]> = {}) => {
  const onChange = vi.fn()
  render(
    <SharedBallTeamCard
      equipo={equipo(scores)} formatoJuego="scramble" modoJuego="gross" currentHole={1} par={4} totales={null}
      foursomeInvertido={false} onToggleInvertido={() => {}} onChange={onChange} theme={theme} {...extra}
    />,
  )
  return onChange
}

describe('número del hoyo de la pareja: parte en el par, como en el resto de la app (inbox 08-dic)', () => {
  it('sin anotar: el par en gris, sin «—» ni botón «Anotar par»', () => {
    tarjeta({})
    expect(screen.queryByRole('button', { name: 'Anotar par 4' })).toBeNull()
    expect(screen.queryByText('—')).toBeNull()
    expect(screen.getByText('4')).toBeTruthy()
    // El lector de pantalla distingue el par propuesto del 4 anotado.
    expect(screen.getByText('Par 4, sin anotar')).toBeTruthy()
  })

  it('con golpes: muestra el número anotado', () => {
    tarjeta({ '1': 3 })
    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.queryByText(/sin anotar/)).toBeNull()
  })

  it('tras un cierre frenado avisa qué falta, con texto', () => {
    tarjeta({}, { faltaGolpe: true })
    expect(screen.getByRole('alert').textContent).toBe('Elige los golpes de este hoyo')
  })
})

describe('HoyoQueNoSeJuega (match decidido)', () => {
  it('no es un botón: no invita a anotar', () => {
    render(<HoyoQueNoSeJuega theme={theme} />)
    expect(screen.getByText('No se juega')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
