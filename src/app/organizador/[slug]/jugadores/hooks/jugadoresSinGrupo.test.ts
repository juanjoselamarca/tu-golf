import { describe, it, expect } from 'vitest'
import { jugadoresSinGrupo } from './jugadoresSinGrupo'

const p = (id: string, nombre: string, equipo: string | null, status = 'approved') => ({
  id, status, player_name: nombre, profiles: null, categories: equipo ? { name: equipo, default_tee_color: null, gender: null } : null,
})

describe('jugadoresSinGrupo', () => {
  it('ofrece solo aprobados sin grupo, juntos por equipo y por nombre', () => {
    const players = [
      p('1', 'Toño', 'Team Junior'), p('2', 'Don Jorge', 'Team Senior'), p('3', 'Benja', 'Team Junior'),
      p('4', 'Retirado', 'Team Junior', 'withdrawn'), p('5', 'Ya en match', 'Team Senior'), p('6', 'Suelto', null),
    ]
    const grupos = [{ players: [{ id: 'gp', player_id: '5', playerName: 'Ya en match' }] }]
    expect(jugadoresSinGrupo(players as never, grupos)).toEqual([
      { equipo: 'Team Junior', jugadores: [{ id: '3', nombre: 'Benja' }, { id: '1', nombre: 'Toño' }] },
      { equipo: 'Team Senior', jugadores: [{ id: '2', nombre: 'Don Jorge' }] },
      { equipo: null, jugadores: [{ id: '6', nombre: 'Suelto' }] },
    ])
  })

  it('con todos asignados no ofrece a nadie', () => {
    expect(jugadoresSinGrupo([p('1', 'A', null)] as never, [{ players: [{ id: 'x', player_id: '1', playerName: 'A' }] }])).toEqual([])
  })
})
