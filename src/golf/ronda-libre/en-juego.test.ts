import { describe, it, expect } from 'vitest'
import { elegirEnJuego, fechaEfectivaEnJuego, DIAS_MAXIMOS_RONDA_EN_JUEGO, type CandidatoEnJuego } from './en-juego'

// 9-dic-2026 15:00 en Chile (UTC-3).
const AHORA = new Date('2026-12-09T18:00:00Z')

const ronda = (id: string, extra: Partial<Extract<CandidatoEnJuego, { tipo: 'ronda' }>> = {}): CandidatoEnJuego => ({
  tipo: 'ronda', id, codigo: id.toUpperCase(), courseName: 'C.G. Los Leones', estado: 'en_curso', fecha: '2026-12-09', anoto: false, ...extra,
})
const torneo = (id: string, estado: Extract<CandidatoEnJuego, { tipo: 'torneo' }>['estado']): CandidatoEnJuego => ({
  tipo: 'torneo', id, slug: id, nombre: `Torneo ${id}`, estado,
})

describe('elegirEnJuego', () => {
  it('sin candidatos vivos: null', () => {
    expect(elegirEnJuego([], AHORA)).toBeNull()
    expect(elegirEnJuego([torneo('t', 'por_jugar'), torneo('f', 'finalizado')], AHORA)).toBeNull()
  })

  it('la ronda que anoto gana a la que solo juego y al torneo en curso', () => {
    const c = [torneo('t', 'en_curso'), ronda('juego'), ronda('anoto', { anoto: true })]
    expect(elegirEnJuego(c, AHORA)?.id).toBe('anoto')
  })

  it('una ronda donde juego sin ser el creador ni anotar igual está en juego, y gana al torneo', () => {
    expect(elegirEnJuego([torneo('t', 'en_curso'), ronda('ajena', { anoto: false })], AHORA)?.id).toBe('ajena')
  })

  it('torneo en curso cuando no hay rondas en curso', () => {
    expect(elegirEnJuego([torneo('t', 'en_curso'), ronda('fin', { estado: 'finalizada' })], AHORA)?.id).toBe('t')
  })

  it('una ronda borrada (no_existe) o sin lectura no cuenta', () => {
    expect(elegirEnJuego([ronda('borrada', { estado: 'no_existe', anoto: true })], AHORA)).toBeNull()
    expect(elegirEnJuego([ronda('sin', { estado: null })], AHORA)).toBeNull()
  })

  it(`una ronda en_curso de hace más de ${DIAS_MAXIMOS_RONDA_EN_JUEGO} día(s) es vieja: no está en juego`, () => {
    expect(elegirEnJuego([ronda('ayer', { fecha: '2026-12-08' })], AHORA)?.id).toBe('ayer')
    expect(elegirEnJuego([ronda('vieja', { fecha: '2026-12-01', anoto: true })], AHORA)).toBeNull()
    expect(elegirEnJuego([ronda('vieja', { fecha: '2026-12-01', anoto: true }), torneo('t', 'en_curso')], AHORA)?.id).toBe('t')
  })

  it('la fecha manda antes que el rango: la tarjeta de ayer que anoto y nadie cerró no le gana a lo de hoy', () => {
    // Ayer anota A (quedó en curso), hoy juega B sin anotarla: B.
    expect(elegirEnJuego([ronda('A', { fecha: '2026-12-08', anoto: true }), ronda('B', { fecha: '2026-12-09' })], AHORA)?.id).toBe('B')
    // El torneo en curso se juega hoy: le gana a la tarjeta de ayer, aunque la anote.
    expect(elegirEnJuego([ronda('A', { fecha: '2026-12-08', anoto: true }), torneo('t', 'en_curso')], AHORA)?.id).toBe('t')
    // El mismo día sigue el rango: la que anoto > la que juego > el torneo.
    expect(elegirEnJuego([torneo('t', 'en_curso'), ronda('juego'), ronda('anoto', { anoto: true })], AHORA)?.id).toBe('anoto')
    // Una ronda sin fecha cuenta como de hoy (su estado manda): la que anoto le gana al torneo.
    expect(elegirEnJuego([torneo('t', 'en_curso'), ronda('s', { fecha: null, anoto: true })], AHORA)?.id).toBe('s')
  })

  it('entre rondas del mismo rango, la más reciente; sin fecha cuenta por su estado', () => {
    expect(elegirEnJuego([ronda('a', { fecha: '2026-12-08' }), ronda('b', { fecha: '2026-12-09' })], AHORA)?.id).toBe('b')
    expect(elegirEnJuego([ronda('s', { fecha: null })], AHORA)?.id).toBe('s')
  })

  it('una fecha futura cuenta como hoy: la ronda de mañana no le gana a la que anoto hoy', () => {
    const c = [ronda('manana', { fecha: '2026-12-10' }), ronda('hoy', { anoto: true })]
    expect(elegirEnJuego(c, AHORA)?.id).toBe('hoy')
    // Mismo rango: empatan como hoy y va primero la de hoy (aunque su id ordene después).
    const mismoRango = [ronda('a-manana', { fecha: '2026-12-10', anoto: true }), ronda('z-hoy', { anoto: true })]
    expect(elegirEnJuego(mismoRango, AHORA)?.id).toBe('z-hoy')
    // Frente a la de ayer, la de mañana cuenta como de hoy: la fecha efectiva manda antes que el rango.
    expect(elegirEnJuego([ronda('ayer', { fecha: '2026-12-08', anoto: true }), ronda('manana', { fecha: '2026-12-10' })], AHORA)?.id).toBe('manana')
    // Un torneo en curso HOY le gana a la ronda agendada para mañana, aunque esa la anote.
    expect(elegirEnJuego([ronda('manana', { fecha: '2026-12-10', anoto: true }), torneo('t', 'en_curso')], AHORA)?.id).toBe('t')
    expect(elegirEnJuego([ronda('manana', { fecha: '2026-12-10' }), torneo('t', 'en_curso')], AHORA)?.id).toBe('t')
  })

  it('fechaEfectivaEnJuego: futura o sin fecha = hoy en Chile; pasada, la suya', () => {
    expect(fechaEfectivaEnJuego('2026-12-11', AHORA)).toBe('2026-12-09')
    expect(fechaEfectivaEnJuego(null, AHORA)).toBe('2026-12-09')
    expect(fechaEfectivaEnJuego('2026-12-08T00:00:00', AHORA)).toBe('2026-12-08')
  })
})
