import { describe, it, expect } from 'vitest'
import { clubOficial, lineaDelEvento, textoDeLaLinea, unirLineaDelEvento } from './linea-del-evento'

const T = (date_start: string | null, nombre: string | null = 'C.G. Los Leones - Los Leones (VARONES)') =>
  ({ date_start, courses: nombre ? { nombre } : null, course_name: null }) as never

describe('lineaDelEvento', () => {
  it('misma fecha: el día primero, con mayúscula, y el club oficial entero', () => {
    const l = lineaDelEvento({ primero: T('2026-12-10'), segundo: T('2026-12-10') })
    expect(l.cancha).toBe('C.G. Los Leones')
    expect(l.mismaFecha).toBe(true)
    expect(textoDeLaLinea(l)).toBe('Jueves 10 dic · C.G. Los Leones')
  })

  it('cancha sin club: su nombre limpio', () => {
    expect(clubOficial('Granadilla')).toBe('Granadilla')
    expect(clubOficial(null)).toBeNull()
  })

  it('unirLineaDelEvento: salta lo que falta y pone mayúscula', () => {
    expect(unirLineaDelEvento([null, 'C.G. Los Leones', undefined])).toBe('C.G. Los Leones')
    expect(unirLineaDelEvento(['jueves 10 dic', null, 'hace 1 min'])).toBe('Jueves 10 dic · hace 1 min')
    expect(unirLineaDelEvento([])).toBe('')
  })

  it('fechas distintas: sin fecha (cada torneo lleva la suya); sin cancha: solo lo que hay', () => {
    const l = lineaDelEvento({ primero: T('2026-12-10', null), segundo: T('2026-12-11') })
    expect(l.fecha).toBeNull()
    expect(textoDeLaLinea(l)).toBe('')
  })
})
