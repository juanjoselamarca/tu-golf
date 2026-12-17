import { describe, expect, it } from 'vitest'
import { idDelCampo, juntarConY, loQueFalta } from './lo-que-falta'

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
    expect(idDelCampo('categories')).toBeNull()
    expect(idDelCampo(null)).toBeNull()
  })
})
