/**
 * Neto en vivo de la copa de 9 en la vista de la ronda (`/ronda-libre/[codigo]`): la tarjeta de una pareja de la copa
 * dice el mismo neto que la tabla del torneo (HCP completo desde el hoyo 1), en la tabla (`TeamLeaderboards`) y en el
 * cuadro ganador, la imagen y el texto para compartir (`rankTeams`). Una ronda libre sigue con strokes por SI.
 * Revisión Fable del #1028, P1.
 *
 * Pareja con 6 golpes de HCP de juego, hoyos 10-18, va en el 15 con +2 gross. Por SI recibe 4 golpes en el 10-15
 * (los de SI 2, 4, 6 y 10): neto −2. Con el HCP completo: −4.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { rankTeams, type Equipo } from './team-ranking'
import { TeamLeaderboards } from '@/app/ronda-libre/[codigo]/components/TeamLeaderboards'
import { netoEnVivoDeLaTarjeta } from '@/golf/leaderboard/neto-en-vivo'
import { crearHcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import type { RondaLibre } from '@/types/ronda'

afterEach(cleanup)

// El % de ganar recibe su entrada; se captura para comparar con y sin el neto en vivo.
const gwi = vi.hoisted(() => ({ ultimo: null as null | ReadonlyArray<{ nombre: string; diff: number; golpesHcpRestantes?: number }> }))
vi.mock('@/app/ronda-libre/[codigo]/components/GwiScramble', () => ({
  GwiScramble: ({ equipos }: { equipos: ReadonlyArray<{ nombre: string; diff: number; golpesHcpRestantes?: number }> }) => {
    gwi.ultimo = equipos
    return null
  },
}))

const SI = [5, 1, 7, 3, 9, 2, 8, 4, 6]
const parMap = Object.fromEntries(SI.map((_, i) => [10 + i, 4]))
const siMap = Object.fromEntries(SI.map((si, i) => [10 + i, si * 2]))
// Hoyos 10-15 jugados: +1 en el 10 y en el 12.
const SCORES = { '10': 5, '11': 4, '12': 5, '13': 4, '14': 4, '15': 4 }

const pareja = (id: string, scores: Record<string, number>): Equipo => ({
  id, nombre: id, handicap_equipo: 12, handicap_equipo_juego: 6, handicap_origen: 'club', jugadorIds: [], scores,
})

const COPA_EN_JUEGO = { formato: 'scramble', estado: 'in_progress', hoyos: 9 }

function ranking(netoEnVivoConHcpCompleto: boolean | undefined) {
  return rankTeams({
    equipos: [pareja('Los Soto', SCORES)], jugadores: [], parMap, siMap, courseHcpMap: {},
    holes: 9, hoyoInicio: 10, formato: 'scramble', modo: 'neto', netoEnVivoConHcpCompleto,
  })
}

describe('rankTeams — neto en vivo de la copa de 9', () => {
  it('tarjeta de copa en juego: −4 (HCP completo); el gross no cambia', () => {
    const [fila] = ranking(netoEnVivoDeLaTarjeta(COPA_EN_JUEGO, 'neto'))
    expect(fila.diff).toBe(-4)
    expect(fila.diffGross).toBe(2)
  })

  it('ronda libre (sin torneo): sigue −2, strokes por SI', () => {
    expect(netoEnVivoDeLaTarjeta(null, 'neto')).toBe(false)
    expect(ranking(netoEnVivoDeLaTarjeta(null, 'neto'))[0].diff).toBe(-2)
    expect(ranking(undefined)[0].diff).toBe(-2)
  })

  it('copa cerrada: el neto de siempre', () => {
    expect(ranking(netoEnVivoDeLaTarjeta({ ...COPA_EN_JUEGO, estado: 'closed' }, 'neto'))[0].diff).toBe(-2)
  })
})

describe('TeamLeaderboards — neto en vivo de la copa de 9', () => {
  const ronda = {
    id: 'r1', codigo: 'COPA1', course_name: 'Los Leones', course_id: 'c1', tees: 'azul', holes: 9, hoyo_inicio: 10,
    fecha: '2026-12-10', estado: 'en_curso', modo_juego: 'neto', formato_juego: 'scramble',
    ronda_libre_jugadores: [{ id: 'j1', nombre: 'Juan', user_id: 'u1', handicap: null, tees: null, scores: {} }],
  } as unknown as RondaLibre

  function pintar(netoEnVivoConHcpCompleto: boolean | undefined) {
    render(
      <TeamLeaderboards
        ronda={ronda}
        equipos={[pareja('Los Soto', SCORES)]}
        parMap={parMap} siMap={siMap} courseHcpMap={{}}
        hcpAMostrar={crearHcpAMostrar(ronda.ronda_libre_jugadores, {}, [], 'todos')}
        fechaDisplay="10 dic" expandedTeam={null} onToggleTeam={() => {}}
        netoEnVivoConHcpCompleto={netoEnVivoConHcpCompleto}
      />,
    )
  }

  it('tarjeta de copa en juego: la tabla dice −4', () => {
    pintar(netoEnVivoDeLaTarjeta(COPA_EN_JUEGO, 'neto'))
    expect(screen.queryAllByText(/^[−-]4$/).length).toBeGreaterThan(0)
    expect(screen.queryAllByText(/^[−-]2$/)).toHaveLength(0)
  })

  it('ronda libre: la tabla sigue diciendo −2', () => {
    pintar(netoEnVivoDeLaTarjeta(null, 'neto'))
    expect(screen.queryAllByText(/^[−-]2$/).length).toBeGreaterThan(0)
    expect(screen.queryAllByText(/^[−-]4$/)).toHaveLength(0)
  })
})

describe('TeamLeaderboards — el % de ganar no cuenta dos veces el HCP restante', () => {
  const ronda = {
    id: 'r1', codigo: 'COPA1', course_name: 'Los Leones', course_id: 'c1', tees: 'azul', holes: 9, hoyo_inicio: 10,
    fecha: '2026-12-10', estado: 'en_curso', modo_juego: 'neto', formato_juego: 'scramble',
    ronda_libre_jugadores: [{ id: 'j1', nombre: 'Juan', user_id: 'u1', handicap: null, tees: null, scores: {} }],
  } as unknown as RondaLibre

  function entradaDelGwi(netoEnVivoConHcpCompleto: boolean): typeof gwi.ultimo {
    gwi.ultimo = null
    render(
      <TeamLeaderboards
        ronda={ronda}
        equipos={[pareja('Los Soto', SCORES), pareja('Los Rojas', { ...SCORES, '11': 5 })]}
        parMap={parMap} siMap={siMap} courseHcpMap={{}}
        hcpAMostrar={crearHcpAMostrar(ronda.ronda_libre_jugadores, {}, [], 'todos')}
        fechaDisplay="10 dic" expandedTeam={null} onToggleTeam={() => {}} enVivo
        netoEnVivoConHcpCompleto={netoEnVivoConHcpCompleto}
      />,
    )
    cleanup()
    return gwi.ultimo
  }

  it('con y sin el neto en vivo de la copa, el GWI recibe el mismo diff (el del motor, por SI) y los mismos golpes que faltan', () => {
    const sin = entradaDelGwi(false)
    const con = entradaDelGwi(true)
    expect(sin).not.toBeNull()
    expect(con).toEqual(sin)
    // Por SI: Los Soto +2 gross con 4 golpes recibidos = −2, y le quedan 2 por recibir.
    const soto = con!.find(e => e.nombre === 'Los Soto')!
    expect(soto.diff).toBe(-2)
    expect(soto.golpesHcpRestantes).toBe(2)
  })
})
