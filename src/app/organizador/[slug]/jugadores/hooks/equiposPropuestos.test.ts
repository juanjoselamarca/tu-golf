import { describe, it, expect } from 'vitest'
import type { Player } from '../types'
import { filasDeLosEquipos, resumenDeLosEquipos, textoDeLosEquiposArmados } from './equiposPropuestos'
import { propuestaDeEquipos, type EleccionDelTrio } from './propuestaDeEquipos'

const jugador = (n: number, indice: number) => ({
  id: `p${n}`, user_id: `u${n}`, player_name: `Jugador ${n}`, status: 'approved', category_id: null,
  handicap_at_registration: indice, profiles: { name: `Jugador ${n}`, indice }, tee_id: null, genero: null, categories: null,
}) as unknown as Player
const scramble = {
  format: 'scramble', formato_juego: 'scramble', team_config: { size: 2, handicap: { modo: 'oficial' } },
  hcp_calc_mode: 'whs', organizer_id: 'org', date_start: '2026-12-19',
} as const
const armar = (n: number, eleccion: EleccionDelTrio = null) => propuestaDeEquipos(
  [2.0, 6.0, 4.0, 9.0, 8.1, 15.8, 12.3, 3.0].slice(0, n).map((v, i) => jugador(i + 1, v)), [], scramble,
  { tamano: 2, unidad: 'pareja', horario: { inicio: '08:30', intervalo: 10, porSalida: 2 }, eleccion },
)
const ctx = { nombreDeCuenta: (u: string) => `Jugador ${u.slice(1)}`, organizerId: 'org' }
const unidad = { uno: 'pareja', varios: 'parejas' }

describe('filasDeLosEquipos', () => {
  it('cada equipo con sus jugadores, salida, anotador y el HCP del servidor tal cual (sin recalcular)', () => {
    const filas = filasDeLosEquipos(armar(4), { estado: 'listo', valores: [2.7, -1] }, ctx)
    expect(filas.map((f) => [f.jugadores, f.hora, f.anota, f.cifra])).toEqual([
      ['Jugador 1 y Jugador 2', '08:30', 'Anota: Jugador 1', '2.7'],
      ['Jugador 3 y Jugador 4', '08:30', 'Anota: Jugador 1', '+1'],
    ])
  })

  it('leyendo = sin cifra; error, sin columna o un equipo sin HCP = «—»', () => {
    const p = armar(4)
    expect(filasDeLosEquipos(p, { estado: 'leyendo' }, ctx).map((f) => f.cifra)).toEqual(['', ''])
    expect(filasDeLosEquipos(p, { estado: 'error' }, ctx).map((f) => f.cifra)).toEqual(['—', '—'])
    expect(filasDeLosEquipos(p, { estado: 'listo', valores: [5, null] }, ctx).map((f) => f.cifra)).toEqual(['5', '—'])
  })

  it('el equipo de 3 lo dice y nombra a los tres', () => {
    const f = filasDeLosEquipos(armar(7, 'trio'), { estado: 'leyendo' }, ctx).find((x) => x.trio)
    expect(f?.jugadores).toBe('Jugador 5, Jugador 6 y Jugador 7')
  })
})

describe('resumenDeLosEquipos', () => {
  const d = { inscripcionCerrada: true, aprobados: 8, cupo: 8, unidad }
  it('par', () => {
    expect(resumenDeLosEquipos(armar(8), d)).toEqual({ titulo: 'Cerró la inscripción: 8 de 8.', detalle: 'Armamos 4 parejas con su salida.' })
  })
  it('con trío', () => {
    expect(resumenDeLosEquipos(armar(7, 'trio'), { ...d, aprobados: 7 }).detalle).toBe('Armamos 2 parejas y un equipo de 3.')
  })
  it('con 3 inscritos y el trío: un solo equipo, sin «0 parejas»', () => {
    expect(resumenDeLosEquipos(armar(3, 'trio'), { ...d, aprobados: 3, cupo: 3 }).detalle).toBe('Armamos un equipo de 3.')
  })
  it('el tercero que entra a una pareja ya armada no la cuenta como armada ahora: se dice que se suma', () => {
    const grupos = [
      { id: 'g1', name: 'Pareja 1', tee_time: null, sort_order: 0, anotador_user_id: null, players: [{ id: 'f1', player_id: 'p1' }, { id: 'f2', player_id: 'p2' }] },
    ] as never[]
    // Pareja 1 (índices altos) es la más débil: el tercero va ahí; los otros 2 arman una pareja nueva.
    const ps = [jugador(1, 30), jugador(2, 28), jugador(3, 2), jugador(4, 4), jugador(5, 6)]
    const p = propuestaDeEquipos(ps, grupos, scramble, { tamano: 2, unidad: 'pareja', horario: { inicio: '08:00', intervalo: 10, porSalida: 2 }, eleccion: 'trio' })
    expect(resumenDeLosEquipos(p, { ...d, aprobados: 5, cupo: 5 }).detalle).toBe('Armamos 1 pareja. Jugador 5 se suma a Pareja 1.')
    expect(textoDeLosEquiposArmados(p, unidad, false)).toBe('1 pareja armada, con hora de salida. Jugador 5 se suma a Pareja 1.')
  })
  it('el aviso de «Usar» dice lo mismo que la nota, en pasado', () => {
    expect(textoDeLosEquiposArmados(armar(8), unidad, false)).toBe('4 parejas armadas, con hora de salida.')
    expect(textoDeLosEquiposArmados(armar(7, 'trio'), unidad, false)).toBe('2 parejas y un equipo de 3 armados, con hora de salida.')
    expect(textoDeLosEquiposArmados(armar(3, 'trio'), unidad, true)).toBe('Un equipo de 3 armado. Falta alguna hora o quién anota.')
  })
  it('esperando pareja', () => {
    expect(resumenDeLosEquipos(armar(7, 'esperar'), { ...d, aprobados: 7 }).detalle).toBe('Armamos 3 parejas con su salida. Jugador 7 espera pareja.')
  })
})
