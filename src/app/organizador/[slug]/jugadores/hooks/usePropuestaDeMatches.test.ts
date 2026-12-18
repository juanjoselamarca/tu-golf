import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { Player, TournamentGroup } from '../types'
import { usePropuestaDeMatches } from './usePropuestaDeMatches'

const jugador = (n: number, cat: 'jr' | 'sr', indice: number, user: string | null = `u${n}`) => ({
  id: `p${n}`, user_id: user, player_name: `Jugador ${n}`, status: 'approved', category_id: cat,
  handicap_at_registration: indice, profiles: { name: `Jugador ${n}`, indice }, tee_id: null, genero: null, categories: null,
}) as unknown as Player
const lados = { A: { id: 'jr', nombre: 'Team Jr.' }, B: { id: 'sr', nombre: 'Team Sr.' } }
const base = {
  tournament: { organizer_id: 'org', hcp_calc_mode: 'whs', tees: undefined },
  players: [jugador(1, 'jr', 9), jugador(2, 'sr', 5), jugador(3, 'jr', 11), jugador(4, 'sr', 9, null)],
  groups: [] as TournamentGroup[],
  lados, horario: { inicio: '08:30', intervalo: 10, porSalida: 1 }, activo: true,
  hcpDeJuego: (id: string) => ({ hcp: ({ p1: 9, p2: 5, p3: 11, p4: 9 } as Record<string, number>)[id], sinIndice: false }),
  courseTees: [], nombresDeAnotadores: null,
}

describe('usePropuestaDeMatches', () => {
  it('copa sin matches: propone los cruces con su hora, el HCP de juego, los golpes y quién anota', () => {
    const { result } = renderHook(() => usePropuestaDeMatches(base))
    expect(result.current?.columna).toBe('HCP')
    expect(result.current?.filas.map((f) => [f.hora, f.jugadores.map((j) => `${j.nombre} ${j.cifra}`), f.linea?.texto, f.anota])).toEqual([
      ['08:30', ['Jugador 1 9', 'Jugador 2 5'], 'Jugador 1 recibe 4', 'Anota: Jugador 1'],
      ['08:40', ['Jugador 3 11', 'Jugador 4 9'], 'Jugador 3 recibe 2', 'Anota: Jugador 3'],
    ])
  })

  it('sin HCP de juego (gross): la columna es el índice inscrito', () => {
    const { result } = renderHook(() => usePropuestaDeMatches({ ...base, hcpDeJuego: null }))
    expect(result.current?.columna).toBe('Índice')
    expect(result.current?.filas[0].jugadores.map((j) => j.cifra)).toEqual(['9.0', '5.0'])
  })

  it('no hay propuesta si no es copa, si los grupos no se rearman o si todos tienen match', () => {
    expect(renderHook(() => usePropuestaDeMatches({ ...base, lados: null })).result.current).toBeNull()
    expect(renderHook(() => usePropuestaDeMatches({ ...base, activo: false })).result.current).toBeNull()
    const armados = [{ id: 'g1', name: 'Match 1', tee_time: null, sort_order: 0, anotador_user_id: null,
      players: base.players.map((p) => ({ id: `f${p.id}`, player_id: p.id, playerName: p.player_name })) }] as unknown as TournamentGroup[]
    expect(renderHook(() => usePropuestaDeMatches({ ...base, groups: armados })).result.current).toBeNull()
  })
})
