import { describe, it, expect } from 'vitest'
import type { Player, TournamentGroup } from '../types'
import { huellaDeLosEquipos, propuestaDeEquipos, type EleccionDelTrio } from './propuestaDeEquipos'

const jugador = (n: number, indice: number | null, user: string | null = `u${n}`, status = 'approved') => ({
  id: `p${n}`, user_id: user, player_name: `Jugador ${n}`, status, category_id: null,
  handicap_at_registration: indice, profiles: { name: `Jugador ${n}`, indice }, tee_id: null, genero: null, categories: null,
}) as unknown as Player

const scramble = {
  format: 'scramble', formato_juego: 'scramble', team_config: { size: 2, handicap: { modo: 'oficial' } },
  hcp_calc_mode: 'whs', organizer_id: 'org', date_start: '2026-12-19',
} as const
const opciones = (eleccion: EleccionDelTrio = null) => ({ tamano: 2, unidad: 'pareja', horario: { inicio: '08:30', intervalo: 10, porSalida: 2 }, eleccion })
/** Índices de Jugador 1..7: las parejas de la lista suman 8, 13 y 24 (la tercera es la de números más altos). */
const INDICES = [2.0, 6.0, 4.0, 9.0, 8.1, 15.8, 12.3]
const siete = INDICES.map((v, i) => jugador(i + 1, v))
const nombres = (p: ReturnType<typeof propuestaDeEquipos>) => p.equipos.map((e) => [e.hora, e.jugadores.map((j) => j.nombre).join(' y '), e.trio])

describe('propuestaDeEquipos', () => {
  it('par: parejas en el orden de la lista, con su salida y quién anota; nadie queda fuera ni hay pregunta', () => {
    const p = propuestaDeEquipos(siete.slice(0, 6), [], scramble, opciones())
    expect(nombres(p)).toEqual([
      ['08:30', 'Jugador 1 y Jugador 2', false],
      ['08:30', 'Jugador 3 y Jugador 4', false],
      ['08:40', 'Jugador 5 y Jugador 6', false],
    ])
    // Un anotador por salida: el primero con cuenta de la salida (las dos parejas de las 08:30 anota Jugador 1).
    expect(p.equipos.map((e) => e.anotadorUserId)).toEqual(['u1', 'u1', 'u5'])
    expect(p.candidatoAlTrio).toBeNull()
    expect(p.faltaElegir).toBe(false)
    expect(p.sinEquipo).toEqual([])
    expect(p.plan.map((g) => g.agregar)).toEqual([['p1', 'p2'], ['p3', 'p4'], ['p5', 'p6']])
  })

  it('impar en scramble de parejas: el séptimo es candidato al trío y hay que elegir antes de usar', () => {
    const p = propuestaDeEquipos(siete, [], scramble, opciones())
    expect(p.candidatoAlTrio).toEqual({ id: 'p7', nombre: 'Jugador 7' })
    expect(p.faltaElegir).toBe(true)
    expect(p.sinEquipo.map((j) => j.id)).toEqual(['p7'])
    expect(p.plan.flatMap((g) => g.agregar)).not.toContain('p7')
  })

  it('«Sumarlo a un equipo de 3»: entra a la pareja propuesta de números más altos y el plan lo escribe ahí', () => {
    const p = propuestaDeEquipos(siete, [], scramble, opciones('trio'))
    expect(nombres(p)[2]).toEqual(['08:40', 'Jugador 5 y Jugador 6 y Jugador 7', true])
    expect(p.plan[2].agregar).toEqual(['p5', 'p6', 'p7'])
    expect(p.sinEquipo).toEqual([])
    expect(p.faltaElegir).toBe(false)
  })

  it('el trío va a la pareja más alta aunque no sea la última de la lista', () => {
    const otros = [jugador(1, 20), jugador(2, 18), jugador(3, 1), jugador(4, 2), jugador(5, 3)]
    const p = propuestaDeEquipos(otros, [], scramble, opciones('trio'))
    expect(p.plan.map((g) => g.agregar)).toEqual([['p1', 'p2', 'p5'], ['p3', 'p4']])
  })

  it('«Esperar a un jugador más»: se usan las parejas y el séptimo queda sin pareja', () => {
    const p = propuestaDeEquipos(siete, [], scramble, opciones('esperar'))
    expect(p.equipos.every((e) => e.jugadores.length === 2)).toBe(true)
    expect(p.sinEquipo.map((j) => j.nombre)).toEqual(['Jugador 7'])
    expect(p.faltaElegir).toBe(false)
  })

  it('sin pregunta del trío: si ya hay un equipo de 3, en un scramble de 4 o en mejor bola', () => {
    const trio = [{ id: 'g1', name: 'Equipo 1', tee_time: null, sort_order: 0, anotador_user_id: null,
      players: ['p8', 'p9', 'p10'].map((id) => ({ id: `f${id}`, player_id: id, playerName: id })) }] as unknown as TournamentGroup[]
    const conTrio = [...siete.slice(0, 6), jugador(8, 1), jugador(9, 1), jugador(10, 1)]
    expect(propuestaDeEquipos(conTrio, trio, scramble, opciones()).candidatoAlTrio).toBeNull()
    expect(propuestaDeEquipos(siete, [], { ...scramble, team_config: { size: 4, handicap: { modo: 'oficial' } } }, { ...opciones(), tamano: 4 }).candidatoAlTrio).toBeNull()
    expect(propuestaDeEquipos(siete, [], { ...scramble, format: 'fourball', formato_juego: 'fourball' }, opciones()).candidatoAlTrio).toBeNull()
  })

  it('solo aprobados: un pendiente no entra ni cuenta para la paridad', () => {
    const conPendiente = [...siete.slice(0, 6), jugador(7, 12.3, 'u7', 'pending')]
    const p = propuestaDeEquipos(conPendiente, [], scramble, opciones())
    expect(p.candidatoAlTrio).toBeNull()
    expect(p.equipos).toHaveLength(3)
  })

  it('respeta lo armado: llena un grupo vacío y sale después de la última salida', () => {
    const grupos = [
      { id: 'g1', name: 'Pareja 1', tee_time: '2026-12-19T11:30:00.000Z', sort_order: 0, anotador_user_id: 'u1',
        players: ['p1', 'p2'].map((id) => ({ id: `f${id}`, player_id: id, playerName: id })) },
      { id: 'g2', name: 'Pareja 2', tee_time: null, sort_order: 1, anotador_user_id: null, players: [] },
    ] as unknown as TournamentGroup[]
    const p = propuestaDeEquipos(siete.slice(0, 6), grupos, scramble, opciones())
    expect(p.equipos.map((e) => [e.id, e.jugadores.map((j) => j.id)])).toEqual([['g2', ['p3', 'p4']], ['nuevo:1', ['p5', 'p6']]])
    expect(p.plan.map((g) => g.id)).toEqual(['g2', null])
  })

  it('2 parejas armadas + 3 tarde: el tercero va a la más débil de todas las completas, aunque ya estuviera armada', () => {
    // Pareja 2 (20 + 18 = 38) pesa más que la nueva (8.1 + 15.8): una regla solo con las propuestas elegiría la nueva.
    const ps = [jugador(1, 2), jugador(2, 6), jugador(3, 20), jugador(4, 18), jugador(5, 8.1), jugador(6, 15.8), jugador(7, 12.3)]
    const grupos = [
      { id: 'g1', name: 'Pareja 1', tee_time: null, sort_order: 0, anotador_user_id: null, players: ['p1', 'p2'].map((id) => ({ id: `f${id}`, player_id: id })) },
      { id: 'g2', name: 'Pareja 2', tee_time: null, sort_order: 1, anotador_user_id: null, players: ['p3', 'p4'].map((id) => ({ id: `f${id}`, player_id: id })) },
    ] as unknown as TournamentGroup[]
    const p = propuestaDeEquipos(ps, grupos, scramble, opciones('trio'))
    expect(p.plan.map((g) => [g.id, g.agregar])).toEqual([[null, ['p5', 'p6']], ['g2', ['p7']]])
    expect(p.equipos.find((e) => e.trio)).toMatchObject({ id: 'g2', jugadores: [{ id: 'p3' }, { id: 'p4' }, { id: 'p7' }] })
    expect(p.sinEquipo).toEqual([])
  })

  it('la huella cambia con quién va, la hora, el anotador y quién queda fuera', () => {
    const a = huellaDeLosEquipos(propuestaDeEquipos(siete, [], scramble, opciones()))
    expect(huellaDeLosEquipos(propuestaDeEquipos(siete, [], scramble, opciones()))).toBe(a)
    expect(huellaDeLosEquipos(propuestaDeEquipos(siete, [], scramble, opciones('trio')))).not.toBe(a)
    expect(huellaDeLosEquipos(propuestaDeEquipos([...siete.slice(0, 6), jugador(7, 12.3, null)], [], scramble, opciones()))).toBe(a)
    expect(huellaDeLosEquipos(propuestaDeEquipos([jugador(1, 2, null), ...siete.slice(1)], [], scramble, opciones()))).not.toBe(a)
    expect(huellaDeLosEquipos(propuestaDeEquipos(siete, [], scramble, { ...opciones(), horario: { inicio: '09:00', intervalo: 10, porSalida: 2 } }))).not.toBe(a)
  })
})
