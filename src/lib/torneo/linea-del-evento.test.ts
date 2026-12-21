import { describe, it, expect } from 'vitest'
import { lineaDelEvento, textoDeLaLinea, unirLineaDelEvento } from './linea-del-evento'
import { FEDEGOLF_CLUBES } from '@/golf/courses/clubes-fedegolf'

const T = (date_start: string | null, nombre: string | null = 'C.G. Los Leones - Los Leones (VARONES)') =>
  ({ date_start, courses: nombre ? { nombre } : null, course_name: null }) as never

const ID_LEONES = FEDEGOLF_CLUBES.find((c) => c.nombre === 'C.G. Los Leones')!.id

describe('lineaDelEvento', () => {
  it('misma fecha: el día primero, con mayúscula, y el club oficial entero', () => {
    const l = lineaDelEvento({ primero: T('2026-12-10'), segundo: T('2026-12-10') })
    expect(l.cancha).toBe('C.G. Los Leones')
    expect(l.mismaFecha).toBe(true)
    expect(textoDeLaLinea(l)).toBe('Jueves 10 dic · C.G. Los Leones')
  })

  it.each([
    ['Club de Golf Los Leones', 'C.G. Los Leones'],
    ['Los Leones', 'C.G. Los Leones'],
    ['C.G. Las Brisas De Santo Domingo / Norte - Este (VARONES)', 'C.G. Las Brisas De Santo Domingo'],
  ])('el club oficial FedeGolf, entero y sin recorrido: «%s» → «%s»', (nombre, club) => {
    expect(lineaDelEvento({ primero: T('2026-12-10', nombre), segundo: T('2026-12-10', nombre) }).cancha).toBe(club)
  })

  it('con el id FedeGolf de la cancha manda el id', () => {
    const primero = { date_start: '2026-12-10', courses: { nombre: 'Cancha Norte', fedegolf_club_id: ID_LEONES }, course_name: null } as never
    expect(lineaDelEvento({ primero, segundo: T('2026-12-10') }).cancha).toBe('C.G. Los Leones')
  })

  it('cancha sin club conocido: su nombre, sin recorrido', () => {
    expect(lineaDelEvento({ primero: T('2026-12-10', 'Cancha del Fundo - Norte'), segundo: T('2026-12-10') }).cancha).toBe('Cancha del Fundo')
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
