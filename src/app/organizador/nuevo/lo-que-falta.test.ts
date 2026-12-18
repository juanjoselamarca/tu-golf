import { describe, expect, it } from 'vitest'
import { bloqueosDeCanchasNoAptas, idDelCampo, juntarConY, loQueFalta, textoDeLoQueFalta } from './lo-que-falta'
import type { CourseOption } from './types'
import type { TournamentConfig } from '@/lib/draft/types'
import { validarFechasDeTorneo } from '@/golf/tournament-fechas'

const b = (code: string, field: string, message: string) => ({ code, field, message })

describe('loQueFalta', () => {
  it('el borrador recién abierto: una palabra por dato y la fecha una sola vez', () => {
    const r = loQueFalta([
      b('name_required', 'name', 'Falta el nombre del torneo'),
      b('date_required', 'date_start', 'Falta la fecha de inicio'),
      b('round_date_required', 'rounds[0].date', 'Falta fecha en la ronda 1'),
      b('round_course_required', 'rounds[0].course_id', 'Falta cancha en la ronda 1'),
      b('modo_required', 'modo', 'Falta elegir Gross o Neto'),
    ])
    expect(r.datos).toBe('nombre, fecha, cancha y Gross o Neto')
    expect(r.reglas).toEqual([])
    expect(r.primerCampo).toBe('name')
  })

  it('las reglas van con su frase, sin repetirse', () => {
    const regla = 'Match Play: elige el modo de bracket'
    const r = loQueFalta([b('match_play_requires_config', 'match_play_config', regla), b('x', 'y', regla)])
    expect(r.datos).toBeNull()
    expect(r.reglas).toEqual([regla])
  })

  it('sin bloqueos no falta nada', () => {
    expect(loQueFalta([])).toEqual({ datos: null, reglas: [], primerCampo: null })
  })
})

describe('juntarConY', () => {
  it('une como se habla', () => {
    expect(juntarConY(['nombre'])).toBe('nombre')
    expect(juntarConY(['nombre', 'fecha'])).toBe('nombre y fecha')
    expect(juntarConY(['a', 'b', 'c'])).toBe('a, b y c')
  })
})

describe('idDelCampo', () => {
  it('lleva cada campo a su elemento', () => {
    expect(idDelCampo('name')).toBe('t-name')
    expect(idDelCampo('date_start')).toBe('t-date')
    expect(idDelCampo('modo')).toBe('t-modo')
    expect(idDelCampo('rounds[0].date')).toBe('r-date-0')
    expect(idDelCampo('rounds[2].course_id')).toBe('r-course-2')
    expect(idDelCampo('format')).toBeNull()
    expect(idDelCampo(null)).toBeNull()
  })
  it('lo que se corrige en «Más opciones» lleva a su sección', () => {
    expect(idDelCampo('team_config.size')).toBe('mas-equipos')
    expect(idDelCampo('stableford_config')).toBe('mas-stableford')
    expect(idDelCampo('hcp_pct')).toBe('mas-hcp-de-juego')
    expect(idDelCampo('match_play_config.bracket_mode')).toBe('mas-match-play')
    expect(idDelCampo('categories[1].name')).toBe('mas-categorias')
  })
})

describe('textoDeLoQueFalta', () => {
  it('une datos y reglas sin dobles puntos aunque la regla ya termine en punto', () => {
    const t = textoDeLoQueFalta({
      datos: 'nombre',
      reglas: ['Cada equipo necesita un nombre distinto.', 'Stableford: elige el modo'],
      primerCampo: 'name',
    })
    expect(t).toBe('nombre. Cada equipo necesita un nombre distinto. Stableford: elige el modo')
    expect(t).not.toMatch(/\.\./)
  })
})

describe('bloqueosDeCanchasNoAptas', () => {
  const noApta = { apta: false, motivo: 'sin_par_por_hoyo', mensaje: 'La cancha no tiene el par por hoyo.', advertencia: null }
  const canchas = [{ id: 'c9', aptitud: { 18: noApta } }] as unknown as CourseOption[]
  const ronda = (round_number: number, course_id: string | null) => ({ round_number, course_id, hole_count: 18 })

  it('el campo apunta al ÍNDICE de la ronda, el mismo id que pone RondasSection (r-course-<i>)', () => {
    const rondas = [ronda(1, 'c9')] as unknown as TournamentConfig['rounds']
    const [b0] = bloqueosDeCanchasNoAptas(rondas, canchas)
    expect(b0.field).toBe('rounds[0].course_id')
    expect(idDelCampo(b0.field)).toBe('r-course-0')
    expect(b0.message).toBe('Ronda 1: La cancha no tiene el par por hoyo.')
  })

  it('con dos rondas lleva a la que corresponde, no a la siguiente', () => {
    const rondas = [ronda(1, null), ronda(2, 'c9')] as unknown as TournamentConfig['rounds']
    expect(bloqueosDeCanchasNoAptas(rondas, canchas).map((b) => b.field)).toEqual(['rounds[1].course_id'])
  })

  it('sin catálogo no bloquea', () => {
    expect(bloqueosDeCanchasNoAptas([ronda(1, 'c9')] as unknown as TournamentConfig['rounds'], [])).toEqual([])
  })
})

describe('los errores de fecha de ronda del validador llevan a su ronda', () => {
  it('fecha absurda en la ronda 1 de dos → r-date-0, no r-date-1', () => {
    const e = validarFechasDeTorneo(
      { date_start: '2026-10-10', rounds: [{ round_number: 1, date: '0001-01-01' }, { round_number: 2, date: '2026-10-11' }] } as never,
      new Date('2026-10-01T12:00:00Z'),
    )
    const deRonda = e.find((x) => x.field.startsWith('rounds['))
    expect(idDelCampo(deRonda?.field ?? null)).toBe('r-date-0')
  })
})
