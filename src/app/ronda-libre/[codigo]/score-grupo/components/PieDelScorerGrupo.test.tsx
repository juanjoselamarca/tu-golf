// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { matchDeLaRonda } from '@/golf/ronda-libre/match-de-la-ronda'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { PieDelScorerGrupo } from './PieDelScorerGrupo'

afterEach(cleanup)

// Ryder del LB Open a 9 hoyos: el que gana del 1 al 4 y empata el 5 y el 6 queda 4&3 en el 6.
const jugadores = [{ id: 'p1', nombre: 'Benja' }, { id: 'p2', nombre: 'Pedro' }]
const hoyos = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
const ronda = { formato_juego: 'match_play' as const, holes: 9, modo_juego: 'neto' as const, hoyo_inicio: 1, ronda_libre_jugadores: jugadores }
const match = (p1: Record<number, number>) => matchDeLaRonda({
  ronda, hoyos, courseHcpPorJugador: { p1: 0, p2: 0 },
  scoresPorJugador: { p1, p2: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4 } },
})
const decidido = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 4, 6: 4 }

const irAlHoyo = vi.fn()
const pintar = (p1: Record<number, number>, idx: number) => render(
  <PieDelScorerGrupo
    matchResult={match(p1)} jugadores={jugadores} hoyoSiguiente={idx + 2} tarjetaCompleta={false}
    currentHoleIdx={idx} isLastHole={false} canFinalize finalizing={false} congelada={false}
    onPrev={() => {}} onNext={() => {}} onFinalize={() => {}} theme={SCORER_THEME} irAlHoyo={irAlHoyo}
  />,
)

describe('PieDelScorerGrupo — match play decidido', () => {
  it('4&3 en el hoyo 6: muestra el resultado y «Finalizar match», sin «Siguiente» al 7', () => {
    pintar(decidido, 5)
    expect(screen.getByRole('status').textContent).toContain('Benja gana 4&3')
    expect(screen.getByRole('button', { name: 'Finalizar match' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Siguiente/ })).toBeNull()
  })

  it('una corrección que devuelve el match a estar vivo (3 arriba, dormie) borra el aviso', () => {
    pintar({ ...decidido, 4: 4 }, 5)
    expect(screen.queryByText(/gana/)).toBeNull()
    // Sin el cierre del match: la barra de tres con «Finalizar» a secas (su nombre accesible sigue siendo el del match).
    expect(screen.queryByText('Finalizar match')).toBeNull()
    expect(screen.getByRole('button', { name: 'Finalizar match' }).textContent).toBe('Finalizar')
    expect(screen.getByRole('button', { name: /Siguiente/ })).toBeTruthy()
  })

  it('revisión Fable 02-dic: el motor cerró el match pero el 3 quedó sin anotar → «Falta anotar el hoyo 3» y lleva al 3', () => {
    pintar({ 1: 3, 2: 3, 4: 3, 5: 3, 6: 3 }, 6)
    expect(screen.queryByText(/gana/)).toBeNull()
    // Sin el cierre del match: la barra de tres con «Finalizar» a secas (su nombre accesible sigue siendo el del match).
    expect(screen.queryByText('Finalizar match')).toBeNull()
    expect(screen.getByRole('button', { name: 'Finalizar match' }).textContent).toBe('Finalizar')
    expect(screen.getByRole('status').textContent).toContain('Falta anotar el hoyo 3')
    fireEvent.click(screen.getByRole('button', { name: 'Ir al hoyo 3' }))
    expect(irAlHoyo).toHaveBeenCalledWith(3)
  })
})
