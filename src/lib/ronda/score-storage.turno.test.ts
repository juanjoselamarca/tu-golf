/**
 * Turno de la cola (tarjeta de torneo con un anotador, migración 20261201100000): la cola lleva el turno con que se
 * anotó su primer golpe pendiente, y se suelta al vaciarse. Así una cola de un turno anterior cae como tardía.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import {
  marcarPendientes, confirmarPendientes, apartarRechazados, hayPendientes, limpiarCopiaLocalDeRonda, cerrarCopiaLocalAlFinalizar,
  recordarTurnoDelAnotador, turnoDelAnotador, turnoDeLaCola,
} from './score-storage'

beforeEach(() => {
  localStorage.clear()
  recordarTurnoDelAnotador('T', null)
})

describe('turno de la cola', () => {
  it('ronda libre (turno desconocido): la cola no lleva turno', () => {
    marcarPendientes('T', 'j1', { 1: 4 })
    expect(turnoDeLaCola('T')).toBeNull()
  })

  it('se fija con el primer pendiente y no cambia aunque el turno vigente suba', () => {
    recordarTurnoDelAnotador('T', 0)
    marcarPendientes('T', 'j1', { 1: 4 })
    recordarTurnoDelAnotador('T', 1)
    marcarPendientes('T', 'j2', { 1: 5 })
    expect(turnoDelAnotador('T')).toBe(1)
    expect(turnoDeLaCola('T')).toBe(0)
  })

  it('cola con golpes sin turno (de antes del cambio): no se le fija un turno que no los vio', () => {
    marcarPendientes('T', 'j1', { 1: 4 })
    recordarTurnoDelAnotador('T', 3)
    marcarPendientes('T', 'j2', { 1: 5 })
    expect(turnoDeLaCola('T')).toBeNull()
  })

  it('se suelta al vaciarse la cola: el próximo golpe va con el turno vigente', () => {
    recordarTurnoDelAnotador('T', 0)
    marcarPendientes('T', 'j1', { 1: 4 })
    recordarTurnoDelAnotador('T', 2)
    confirmarPendientes('T', 'j1', { 1: 4 })
    expect(hayPendientes('T')).toBe(false)
    expect(turnoDeLaCola('T')).toBeNull()
    marcarPendientes('T', 'j1', { 2: 5 })
    expect(turnoDeLaCola('T')).toBe(2)
  })

  it('confirmar una parte no suelta el turno', () => {
    recordarTurnoDelAnotador('T', 0)
    marcarPendientes('T', 'j1', { 1: 4, 2: 5 })
    confirmarPendientes('T', 'j1', { 1: 4 })
    expect(turnoDeLaCola('T')).toBe(0)
  })

  it('apartar lo último también vacía la cola y suelta el turno', () => {
    recordarTurnoDelAnotador('T', 3)
    marcarPendientes('T', 'j1', { 1: 4 })
    apartarRechazados('T', 'j1', { 1: 4 })
    expect(turnoDeLaCola('T')).toBeNull()
  })

  it('un turno huérfano (cola vacía) no se hereda', () => {
    localStorage.setItem('ronda_grupo_pendientes_turno_T', '0')
    recordarTurnoDelAnotador('T', 4)
    marcarPendientes('T', 'j1', { 1: 4 })
    expect(turnoDeLaCola('T')).toBe(4)
  })

  it('marcar sin valores no deja turno', () => {
    recordarTurnoDelAnotador('T', 1)
    marcarPendientes('T', 'j1', {})
    expect(turnoDeLaCola('T')).toBeNull()
  })

  it('cada ronda con lo suyo, y se borra con la copia del grupo', () => {
    recordarTurnoDelAnotador('T', 1)
    recordarTurnoDelAnotador('U', 5)
    marcarPendientes('T', 'j1', { 1: 4 })
    marcarPendientes('U', 'j1', { 1: 4 })
    expect(turnoDeLaCola('T')).toBe(1)
    expect(turnoDeLaCola('U')).toBe(5)
    limpiarCopiaLocalDeRonda('T')
    expect(turnoDeLaCola('T')).toBeNull()
    cerrarCopiaLocalAlFinalizar('U')
    expect(turnoDeLaCola('U')).toBeNull()
    recordarTurnoDelAnotador('U', null)
  })

  it('un valor corrupto vale como sin turno', () => {
    localStorage.setItem('ronda_grupo_pendientes_turno_T', 'x')
    expect(turnoDeLaCola('T')).toBeNull()
  })
})
