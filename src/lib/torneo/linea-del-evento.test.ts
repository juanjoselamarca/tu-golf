import { describe, it, expect } from 'vitest'
import { lineaDelEvento, textoDeLaLinea } from './linea-del-evento'

const T = (date_start: string | null, nombre: string | null = 'C.G. Los Leones - Los Leones (VARONES)') =>
  ({ date_start, courses: nombre ? { nombre } : null, course_name: null }) as never

describe('lineaDelEvento', () => {
  it('misma fecha: cancha limpia y el día', () => {
    const l = lineaDelEvento({ primero: T('2026-12-10'), segundo: T('2026-12-10') })
    expect(l.cancha).toBe('Los Leones')
    expect(l.mismaFecha).toBe(true)
    expect(textoDeLaLinea(l)).toMatch(/^Los Leones · .*10 dic/)
  })

  it('fechas distintas: sin fecha (cada torneo lleva la suya); sin cancha: solo lo que hay', () => {
    const l = lineaDelEvento({ primero: T('2026-12-10', null), segundo: T('2026-12-11') })
    expect(l.fecha).toBeNull()
    expect(textoDeLaLinea(l)).toBe('')
  })
})
