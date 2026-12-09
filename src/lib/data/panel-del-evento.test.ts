import { describe, it, expect } from 'vitest'
import { contarPreparacion } from './panel-del-evento'

const g = (jugadores: Array<string | null>, anotador: string | null = null) => ({
  anotador_user_id: anotador,
  tournament_group_players: jugadores.map((player_id, i) => ({ id: `m${i}`, player_id: player_id as string, jugador_ronda_id: null })),
})

describe('contarPreparacion', () => {
  it('cuenta aprobados, grupos con jugadores, anotadores y los aprobados sin grupo', () => {
    const jugadores = [
      { id: 'a', status: 'approved' }, { id: 'b', status: 'approved' }, { id: 'c', status: 'approved' },
      { id: 'd', status: 'pending' }, { id: 'e', status: 'rejected' },
    ]
    const p = contarPreparacion(jugadores, [g(['a', 'b'], 'u1'), g([]), g(['d'])])
    // El grupo vacío no cuenta; el de «d» (pendiente) sí es un grupo con jugadores, como en el inicio.
    expect(p).toEqual({ inscritos: 3, grupos: 2, conAnotador: 1, sinGrupo: 1 })
  })

  it('sin nada: todo en cero', () => {
    expect(contarPreparacion([], [])).toEqual({ inscritos: 0, grupos: 0, conAnotador: 0, sinGrupo: 0 })
  })
})
