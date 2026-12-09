import { describe, it, expect } from 'vitest'
import { elegirEnJuego, DIAS_MAXIMOS_RONDA_EN_JUEGO, type CandidatoEnJuego } from './en-juego'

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

  it('entre rondas del mismo rango, la más reciente; sin fecha cuenta por su estado', () => {
    expect(elegirEnJuego([ronda('a', { fecha: '2026-12-08' }), ronda('b', { fecha: '2026-12-09' })], AHORA)?.id).toBe('b')
    expect(elegirEnJuego([ronda('s', { fecha: null })], AHORA)?.id).toBe('s')
  })
})
