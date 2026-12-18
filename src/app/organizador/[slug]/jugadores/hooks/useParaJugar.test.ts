import { describe, it, expect } from 'vitest'
import { listaDeChequeoDeInicio } from '@/lib/data/tournaments/lista-de-chequeo-de-inicio'
import { filasParaJugar } from '@/lib/data/tournaments/para-jugar'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { Player, TournamentGroup } from '../types'
import { cupoDelTorneo, entradaParaJugar, nueveDelTorneo, type ArgsParaJugar } from './useParaJugar'

const jugador = (n: number, o: Partial<Player> = {}): Player => ({
  id: `j${n}`, user_id: `u${n}`, player_name: `Jugador ${n}`, profiles: { name: `Jugador ${n}`, indice: 10 },
  handicap_at_registration: 10, status: 'approved', category_id: n % 2 === 1 ? 'jr' : 'sr', tee_id: null,
  categories: null, ...o,
} as Player)
const categorias = [{ id: 'sr', name: 'Team Sr.' }, { id: 'jr', name: 'Team Jr.' }]
const tee = (id: string, nombre: string): CourseTeeRow => ({ id, nombre, rating: 70, slope: 120, yardaje_total: 6000 })
const grupo = (i: number, hora: string | null, ids: string[]): TournamentGroup => ({
  id: `g${i}`, name: `Match ${i}`, tee_time: hora, players: ids.map((player_id) => ({ player_id })), anotador_user_id: null,
} as unknown as TournamentGroup)

const ryder = {
  format: 'match_play', formato_juego: 'match_play', modo_juego: 'neto', hole_count: 9, hoyo_inicio: 1, max_players: 12, tees: 'Azul',
}

function entrada(o: Partial<ArgsParaJugar> & { players: Player[] }) {
  const base: ArgsParaJugar = {
    tournament: ryder, status: 'open', lista: null, groups: [], categorias, courseTees: [tee('t1', 'Azul')], inscribeElComite: false, propuestos: 0, ...o,
  }
  const lista = listaDeChequeoDeInicio({ format: 'match_play', players: base.players, groups: base.groups, torneo: { categorias } })
  return entradaParaJugar({ ...base, lista })
}

describe('entradaParaJugar: la Ryder del mockup', () => {
  it('pantalla 4: abierta con 8 de 12, equipos en orden Jr. y Sr. con sus aprobados', () => {
    const e = entrada({ players: Array.from({ length: 8 }, (_, i) => jugador(i + 1)) })
    expect(e).toMatchObject({ format: 'match_play', modo: 'neto', esMatch: true, nueve: 'Front 9 · Out', quienInscribe: 'jugadores', inscripcionAbierta: true })
    expect(e.equipos).toEqual([{ nombre: 'Team Jr.', lado: 'a', jugadores: 4 }, { nombre: 'Team Sr.', lado: 'b', jugadores: 4 }])
    expect(e.primeraSalida).toBeNull()
    expect(filasParaJugar(e).map((f) => f.estado)).toEqual(['listo', 'listo', 'todavia_no', 'todavia_no', 'todavia_no'])
  })

  it('cupo lleno: la inscripción queda cerrada aunque el torneo siga en «open»', () => {
    const e = entrada({ players: Array.from({ length: 12 }, (_, i) => jugador(i + 1)) })
    expect(e.inscripcionAbierta).toBe(false)
  })

  it('pendientes y retirados no cuentan en los equipos', () => {
    const e = entrada({ players: [jugador(1), jugador(2), jugador(3, { status: 'pending' }), jugador(4, { status: 'withdrawn' })] })
    expect(e.equipos?.map((q) => q.jugadores)).toEqual([1, 1])
  })

  it('pantalla 8: horas de los matches con jugadores en hora de Chile y en orden; el que no tiene tee, por nombre', () => {
    const players = [jugador(1, { tee_id: 't1' }), jugador(2, { tee_id: 't1' }), jugador(9)]
    const groups = [grupo(2, '2026-12-12T12:40:00Z', ['j2']), grupo(1, '2026-12-12T11:30:00Z', ['j1']), grupo(3, '2026-12-12T13:00:00Z', [])]
    // El torneo no dice qué tee: el que no eligió uno queda sin tee.
    const e = entrada({ players, groups, tournament: { ...ryder, tees: undefined }, courseTees: [{ ...tee('t1', 'Azul'), genero: 'M' }] })
    expect(e.armados).toBe(2)
    expect(e.horasDeSalida).toEqual(['08:30', '09:40'])
    expect(e.sinTee).toEqual(['Jugador 9'])
  })

  it('pantalla 6: los que juegan el tee del torneo o de su categoría quedan por confirmar; el elegido y el retirado no', () => {
    const players = [jugador(1), jugador(2, { categories: { default_tee_color: 'Blanco' } as Player['categories'] }), jugador(3, { tee_id: 't1' }), jugador(4, { status: 'withdrawn' })]
    const e = entrada({ players, courseTees: [tee('t1', 'Azul'), tee('t2', 'Blanco')] })
    expect(e.teesSugeridos).toBe(2)
    expect(e.sinTee).toEqual([])
  })

  it('pantalla 10: inscribe el comité, nunca «esperando el cierre»', () => {
    const e = entrada({ players: [jugador(1)], inscribeElComite: true })
    expect(e).toMatchObject({ quienInscribe: 'comite', inscripcionAbierta: false })
  })

  it('stroke play individual: sin equipos', () => {
    const e = entrada({ players: [jugador(1)], tournament: { ...ryder, format: 'stroke_play', formato_juego: 'stroke_play', hole_count: 18 } })
    expect(e).toMatchObject({ esMatch: false, equipos: null, nueve: null })
  })
})

describe('nueveDelTorneo', () => {
  it('18 hoyos: null; 9 por el 1: Front 9; 9 por el 10 en bola compartida: Back 9', () => {
    expect(nueveDelTorneo({ hole_count: 18, hoyo_inicio: 1, formato_juego: 'stroke_play' })).toBeNull()
    expect(nueveDelTorneo({ hole_count: 9, hoyo_inicio: 1, formato_juego: 'match_play' })).toBe('Front 9 · Out')
    expect(nueveDelTorneo({ hole_count: 9, hoyo_inicio: 10, formato_juego: 'scramble' })).toBe('Back 9 · In')
    // Sin formato_juego, el formato resuelto sale de `format` (resolveFormatoJuego): sigue siendo el Back 9.
    expect(nueveDelTorneo({ hole_count: 9, hoyo_inicio: 10, formato_juego: null, format: 'scramble' })).toBe('Back 9 · In')
  })
})

describe('cupoDelTorneo', () => {
  it('cuenta aprobados; sin cupo nunca se llena', () => {
    const ps = [jugador(1), jugador(2), jugador(3, { status: 'pending' })]
    expect(cupoDelTorneo(2, ps)).toEqual({ aprobados: 2, cupo: 2, lleno: true })
    expect(cupoDelTorneo(null, ps)).toEqual({ aprobados: 2, cupo: null, lleno: false })
    expect(cupoDelTorneo(0, ps)).toEqual({ aprobados: 2, cupo: null, lleno: false })
  })
})
