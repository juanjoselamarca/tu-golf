import { describe, it, expect } from 'vitest'
import { contarPreparacion } from './panel-del-evento'

const g = (jugadores: Array<string | null>, anotador: string | null = null) => ({
  anotador_user_id: anotador,
  tournament_group_players: jugadores.map((player_id, i) => ({ id: `m${i}`, player_id: player_id as string, jugador_ronda_id: null })),
})

describe('contarPreparacion', () => {
  const jugadores = [
    { id: 'a', status: 'approved' }, { id: 'b', status: 'approved' }, { id: 'c', status: 'approved' },
    { id: 'd', status: 'pending' }, { id: 'e', status: 'rejected' },
  ]

  it('cuenta aprobados, grupos con aprobados, anotadores y los aprobados sin grupo (como la hoja de inicio)', () => {
    const p = contarPreparacion(jugadores, [g(['a', 'b'], 'u1'), g([]), g(['d'])], 'scramble')
    // El grupo vacío no cuenta; el de «d» (pendiente) tampoco: la hoja de inicio solo mira a los aprobados.
    expect(p).toEqual({ inscritos: 3, grupos: 1, incompletos: 0, conAnotador: 1, sinGrupo: 1 })
  })

  it('match play: solo los matches completos están armados; los otros son incompletos', () => {
    const p = contarPreparacion(jugadores, [g(['a', 'b'], 'u1'), g(['c', 'd'], 'u2')], 'match_play')
    // «c» con un pendiente: para el inicio es un match de 1 → incompleto (y su anotador no cuenta).
    expect(p).toEqual({ inscritos: 3, grupos: 1, incompletos: 1, conAnotador: 1, sinGrupo: 0 })
  })

  it('fuera de match play un grupo de 1 está armado', () => {
    expect(contarPreparacion(jugadores, [g(['c'])], 'stroke_play')).toMatchObject({ grupos: 1, incompletos: 0, sinGrupo: 2 })
  })

  it('sin nada: todo en cero', () => {
    expect(contarPreparacion([], [], 'match_play')).toEqual({ inscritos: 0, grupos: 0, incompletos: 0, conAnotador: 0, sinGrupo: 0 })
  })
})
