import { describe, it, expect } from 'vitest'
import { candidatosPorEquipo } from './candidatosPorEquipo'

const p = (id: string, nombre: string, equipo: string | null, status = 'approved') => ({
  id, status, player_name: nombre, profiles: null, categories: equipo ? { name: equipo, default_tee_color: null, gender: null } : null,
})

describe('candidatosPorEquipo', () => {
  it('ofrece solo aprobados sin grupo, juntos por equipo y por nombre', () => {
    const players = [
      p('1', 'Toño', 'Team Junior'), p('2', 'Don Jorge', 'Team Senior'), p('3', 'Benja', 'Team Junior'),
      p('4', 'Retirado', 'Team Junior', 'withdrawn'), p('5', 'Ya en match', 'Team Senior'), p('6', 'Suelto', null),
    ]
    const grupos = [{ name: 'M1', ronda_libre_id: null, players: [{ id: 'gp', player_id: '5', playerName: 'Ya en match' }] }]
    expect(candidatosPorEquipo(players as never, grupos)).toEqual([
      { equipo: 'Team Junior', jugadores: [{ id: '3', nombre: 'Benja' }, { id: '1', nombre: 'Toño' }] },
      { equipo: 'Team Senior', jugadores: [{ id: '2', nombre: 'Don Jorge' }] },
      { equipo: null, jugadores: [{ id: '6', nombre: 'Suelto' }] },
    ])
  })

  it('con todos asignados no ofrece a nadie', () => {
    expect(candidatosPorEquipo([p('1', 'A', null)] as never, [{ name: 'M1', ronda_libre_id: null, players: [{ player_id: '1' }] }])).toEqual([])
  })

  describe('copa por equipos: un match es uno de cada equipo', () => {
    const lados = { A: { id: 'cj', nombre: 'Team Junior' }, B: { id: 'cs', nombre: 'Team Senior' } }
    const c = (id: string, nombre: string, lado: 'cj' | 'cs' | null) => ({
      ...p(id, nombre, lado === 'cj' ? 'Team Junior' : lado === 'cs' ? 'Team Senior' : null), category_id: lado,
    })
    const players = [c('j1', 'Benja', 'cj'), c('j2', 'Toño', 'cj'), c('s1', 'Don Jorge', 'cs'), c('x', 'Sin equipo', null)]
    const match = (...ids: string[]) => ({ name: 'M1', ronda_libre_id: null, players: ids.map((player_id) => ({ player_id })) })

    it('con un Junior en el match solo ofrece Senior (nunca dos del mismo equipo)', () => {
      const grupos = [match('j1')]
      expect(candidatosPorEquipo(players as never, grupos, { lados, grupo: grupos[0] })).toEqual([
        { equipo: 'Team Senior', jugadores: [{ id: 's1', nombre: 'Don Jorge' }] },
      ])
    })

    it('match vacío: ofrece los dos equipos, pero no al que no tiene equipo (el inicio lo rechaza)', () => {
      const grupos = [match()]
      expect(candidatosPorEquipo(players as never, grupos, { lados, grupo: grupos[0] })).toEqual([
        { equipo: 'Team Junior', jugadores: [{ id: 'j1', nombre: 'Benja' }, { id: 'j2', nombre: 'Toño' }] },
        { equipo: 'Team Senior', jugadores: [{ id: 's1', nombre: 'Don Jorge' }] },
      ])
    })

    it('sin copa no filtra por equipo', () => {
      const grupos = [match('j1')]
      expect(candidatosPorEquipo(players as never, grupos).flatMap((e) => e.jugadores.map((j) => j.id))).toEqual(['j2', 's1', 'x'])
    })
  })
})

