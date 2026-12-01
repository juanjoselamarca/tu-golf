import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { SharedBallTeamCard } from './SharedBallTeamCard'
import { HoyoQueNoSeJuega } from './NumeroVacioDelHoyo'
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

describe('número del hoyo de la pareja (LB-16)', () => {
  it('ronda libre: el hoyo sin anotar muestra el par en gris (lo de siempre)', () => {
    tarjeta({})
    expect(screen.queryByRole('button', { name: 'Anotar par 4' })).toBeNull()
    expect(screen.getByText('4')).toBeTruthy()
  })

  it('torneo: vacío (—), y tocarlo anota el par (delta 0)', () => {
    const onChange = tarjeta({}, { sinValorPorDefecto: true })
    const boton = screen.getByRole('button', { name: 'Anotar par 4' })
    expect(boton.textContent).toContain('—')
    fireEvent.click(boton)
    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('torneo con golpes: muestra el número, sin el botón de par', () => {
    tarjeta({ '1': 3 }, { sinValorPorDefecto: true })
    expect(screen.queryByRole('button', { name: 'Anotar par 4' })).toBeNull()
    expect(screen.getByText('3')).toBeTruthy()
  })

  it('tras un «Siguiente» frenado avisa qué falta, con texto', () => {
    tarjeta({}, { sinValorPorDefecto: true, faltaGolpe: true })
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
