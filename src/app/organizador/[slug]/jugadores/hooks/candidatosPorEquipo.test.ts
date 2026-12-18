import { describe, it, expect } from 'vitest'
import { candidatosDelGrupo, candidatosPorEquipo, capacidadDeLosGrupos, motivoGrupoNoDisponible, trioDeLosGrupos } from './candidatosPorEquipo'
import { ladosOcupadosDelMatch } from '@/lib/data/tournaments/copa'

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

    // Revisión #1012: los lados se calculaban con todos los del match, también los pendientes (que no juegan).
    it('un Junior pendiente en el match no bloquea a los Junior aprobados', () => {
      const conPendiente = [...players, { ...c('jp', 'Pendiente', 'cj'), status: 'pending' }]
      const grupos = [match('jp')]
      expect(candidatosPorEquipo(conPendiente as never, grupos, { lados, grupo: grupos[0] })).toEqual([
        { equipo: 'Team Junior', jugadores: [{ id: 'j1', nombre: 'Benja' }, { id: 'j2', nombre: 'Toño' }] },
        { equipo: 'Team Senior', jugadores: [{ id: 's1', nombre: 'Don Jorge' }] },
      ])
    })

    it('cuenta los aprobados sin grupo que no se ofrecen por no tener equipo', () => {
      const grupos = [match('j1')]
      expect(candidatosDelGrupo(players as never, grupos, { lados, grupo: grupos[0] }).sinEquipo).toBe(1)
      expect(candidatosDelGrupo(players as never, grupos).sinEquipo).toBe(0)
    })

    it('ladosOcupadosDelMatch: solo aprobados con equipo', () => {
      const todos = [...players, { ...c('jp', 'Pendiente', 'cj'), status: 'pending' }]
      expect([...ladosOcupadosDelMatch(match('jp', 's1', 'x'), todos, lados)]).toEqual(['B'])
      expect(ladosOcupadosDelMatch(match(), todos, lados).size).toBe(0)
    })

    it('motivoGrupoNoDisponible: lleno, ya tiene su equipo, o disponible (su propio grupo siempre)', () => {
      const todos = [...players, c('s2', 'Otro Senior', 'cs'), { ...c('jp', 'Pendiente', 'cj'), status: 'pending' }]
      const benja = todos[0]
      expect(motivoGrupoNoDisponible(benja, match('s1', 's2'), todos, 2, lados)).toBe('lleno')
      expect(motivoGrupoNoDisponible(benja, match('j2'), todos, 2, lados)).toBe('ya tiene Team Junior')
      expect(motivoGrupoNoDisponible(benja, match('s1'), todos, 2, lados)).toBeNull()
      expect(motivoGrupoNoDisponible(benja, match('jp', 's1'), todos, 2, lados)).toBeNull()
      expect(motivoGrupoNoDisponible(benja, match('j1', 'j2'), todos, 2, lados)).toBeNull()
      // Sin copa ni tope (grupo individual): todo se puede.
      expect(motivoGrupoNoDisponible(benja, match('j2', 's1', 's2'), todos, null, null)).toBeNull()
    })

    it('sin copa no filtra por equipo', () => {
      const grupos = [match('j1')]
      expect(candidatosPorEquipo(players as never, grupos).flatMap((e) => e.jugadores.map((j) => j.id))).toEqual(['j2', 's1', 'x'])
    })
  })
})


describe('capacidadDeLosGrupos (trío en scramble de parejas, Juanjo 18-dic)', () => {
  const grupo = (id: string, ids: string[], handicap_comite: number | null = null) => ({ id, players: ids.map((player_id) => ({ player_id })), handicap_comite })
  const todos = () => true
  const parejas = [grupo('e1', ['1', '2']), grupo('e2', ['3', '4']), grupo('e3', ['5', '6'])]

  it('7 inscritos y sin trío: cada pareja puede recibir al séptimo', () => {
    const cap = capacidadDeLosGrupos('scramble', { size: 2 }, parejas, todos, 7)
    expect(parejas.map(cap)).toEqual([3, 3, 3])
  })

  it('con el trío armado, solo el trío llega a 3; el resto vuelve a 2', () => {
    const grupos = [grupo('e1', ['1', '2']), grupo('e2', ['3', '4']), grupo('e3', ['5', '6', '7'])]
    const cap = capacidadDeLosGrupos('scramble', { size: 2 }, grupos, todos, 7)
    expect(grupos.map(cap)).toEqual([2, 2, 3])
  })

  it('número par de inscritos: nunca un trío', () => {
    expect(parejas.map(capacidadDeLosGrupos('scramble', { size: 2 }, parejas, todos, 8))).toEqual([2, 2, 2])
  })

  it('% personalizados de pareja y sin HCP del comité: toda pareja puede recibir al tercero (su HCP va después, a mano)', () => {
    const conComite = [grupo('e1', ['1', '2']), grupo('e2', ['3', '4'], 5)]
    const config = { size: 2, handicap: { modo: 'personalizado', porcentajes: [40, 10] } }
    expect(conComite.map(capacidadDeLosGrupos('scramble', config, conComite, todos, 5))).toEqual([3, 3])
  })

  it('un pendiente no cuenta: el grupo con un tercero sin aprobar no es el trío', () => {
    const grupos = [grupo('e1', ['1', '2', 'pend']), grupo('e2', ['3', '4'])]
    const cap = capacidadDeLosGrupos('scramble', { size: 2 }, grupos, (id) => id !== 'pend', 5)
    expect(grupos.map(cap)).toEqual([3, 3])
  })

  it('foursome, mejor bola y stroke play: igual que antes', () => {
    expect(capacidadDeLosGrupos('foursome', { size: 2 }, parejas, todos, 7)(parejas[0])).toBe(2)
    expect(capacidadDeLosGrupos('best_ball', { size: 2 }, parejas, todos, 7)(parejas[0])).toBe(2)
    expect(capacidadDeLosGrupos('stroke_play', null, parejas, todos, 7)(parejas[0])).toBeNull()
  })
})

describe('trioDeLosGrupos (la tarjeta del trío)', () => {
  const grupo = (id: string, ids: string[], handicap_comite: number | null = null) => ({ id, players: ids.map((player_id) => ({ player_id })), handicap_comite })
  const todos = () => true
  const grupos = (comite: number | null = null) => [grupo('e1', ['1', '2']), grupo('e2', ['3', '4']), grupo('e3', ['5', '6', '7'], comite)]
  const personalizado = { size: 2, handicap: { modo: 'personalizado', porcentajes: [40, 10] } }

  it('oficial: el de 3 es el trío con HCP; las parejas no son trío', () => {
    const g = grupos()
    expect(g.map(trioDeLosGrupos('scramble', { size: 2 }, g, todos, 7))).toEqual([null, null, 'con_hcp'])
  })

  it('personalizado sin HCP a mano: el de 3 es un trío sin HCP (su tarjeta lo dice)', () => {
    const g = grupos()
    expect(g.map(trioDeLosGrupos('scramble', personalizado, g, todos, 7))).toEqual([null, null, 'sin_hcp'])
  })

  it('personalizado con HCP a mano: trío con HCP', () => {
    const g = grupos(8)
    expect(trioDeLosGrupos('scramble', personalizado, g, todos, 7)(g[2])).toBe('con_hcp')
  })

  it('8 aprobados o dos grupos de 3: ninguno es el trío (la tarjeta dice cuántos sobran)', () => {
    const g = grupos()
    expect(trioDeLosGrupos('scramble', { size: 2 }, g, todos, 8)(g[2])).toBeNull()
    const dos = [grupo('e1', ['1', '2', '8']), grupo('e2', ['3', '4', '9'])]
    expect(dos.map(trioDeLosGrupos('scramble', { size: 2 }, dos, todos, 7))).toEqual([null, null])
  })

  it('fuera del scramble de parejas, nunca', () => {
    const g = grupos()
    expect(trioDeLosGrupos('foursome', { size: 2 }, g, todos, 7)(g[2])).toBeNull()
  })
})
