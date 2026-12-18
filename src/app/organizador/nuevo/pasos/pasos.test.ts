import { describe, it, expect } from 'vitest'
import { bloqueosPorPaso, botonPrincipal, pasoAnterior, pasoDelCampo, pasoSiguiente, primerPasoConFalta, rondasConCanchaPropuesta } from './pasos'

const b = (field: string, code = 'x') => ({ code, field, message: code })

describe('pasos de «Nuevo torneo»', () => {
  it('cada campo se corrige en su paso', () => {
    expect(pasoDelCampo('name')).toBe('basico')
    expect(pasoDelCampo('date_start')).toBe('basico')
    expect(pasoDelCampo('first_tee_time')).toBe('basico')
    // La fecha de la ronda 1 es la fecha de inicio; la de la ronda 2 se pone en la lista de rondas.
    expect(pasoDelCampo('rounds[0].date')).toBe('basico')
    expect(pasoDelCampo('rounds.0.date')).toBe('basico')
    expect(pasoDelCampo('rounds[1].date')).toBe('cancha')
    expect(pasoDelCampo('rounds[0].course_id')).toBe('cancha')
    expect(pasoDelCampo('rounds.2.hole_count')).toBe('cancha')
    expect(pasoDelCampo('rounds')).toBe('cancha')
    expect(pasoDelCampo('modo')).toBe('como')
    expect(pasoDelCampo('categories.0.name')).toBe('como')
    expect(pasoDelCampo('match_play_config')).toBe('como')
    expect(pasoDelCampo('description')).toBe('como')
    expect(pasoDelCampo(null)).toBe('como')
  })

  it('reparte los bloqueos y dice cuál es el primer paso con algo por completar', () => {
    const porPaso = bloqueosPorPaso([b('modo'), b('rounds[0].course_id'), b('name'), b('rounds[0].date')])
    expect(porPaso.basico.map((x) => x.field)).toEqual(['name', 'rounds[0].date'])
    expect(porPaso.cancha.map((x) => x.field)).toEqual(['rounds[0].course_id'])
    expect(porPaso.como.map((x) => x.field)).toEqual(['modo'])
    expect(primerPasoConFalta(porPaso)).toBe('basico')
    expect(primerPasoConFalta(bloqueosPorPaso([b('modo')]))).toBe('como')
    expect(primerPasoConFalta(bloqueosPorPaso([]))).toBeNull()
  })

  it('Siguiente mientras falte algo y quede paso; Crear torneo en el último o si ya no falta nada', () => {
    expect(pasoSiguiente('basico')).toBe('cancha')
    expect(pasoSiguiente('cancha')).toBe('como')
    expect(pasoSiguiente('como')).toBeNull()
    expect(botonPrincipal('basico', false)).toBe('siguiente')
    expect(botonPrincipal('cancha', false)).toBe('siguiente')
    expect(botonPrincipal('como', false)).toBe('crear')
    // Repetir: con la fecha puesta ya no falta nada y se crea desde el paso 1.
    expect(botonPrincipal('basico', true)).toBe('crear')
  })
})

describe('pasoAnterior', () => {
  it('el 1 no tiene; el 2 vuelve al 1 y el 3 al 2', () => {
    expect(pasoAnterior('basico')).toBeNull()
    expect(pasoAnterior('cancha')).toBe('basico')
    expect(pasoAnterior('como')).toBe('cancha')
  })
})

describe('rondasConCanchaPropuesta — la cancha de siempre, al llegar a «Cancha»', () => {
  const sinCancha = [{ round_number: 1, date: null, course_id: null, hole_count: 18 as const, tee_assignment_mode: 'per_player' as const }]

  it('camino 1→3→2: ir a «Cómo se juega» no la pone; llegar después a «Cancha», sí', () => {
    expect(rondasConCanchaPropuesta('como', sinCancha, 'leones')).toBeNull()
    expect(rondasConCanchaPropuesta('cancha', sinCancha, 'leones')?.[0].course_id).toBe('leones')
  })

  it('no pisa una cancha elegida, ni propone sin cancha habitual o con varias rondas', () => {
    expect(rondasConCanchaPropuesta('cancha', [{ ...sinCancha[0], course_id: 'polo' }], 'leones')).toBeNull()
    expect(rondasConCanchaPropuesta('cancha', sinCancha, null)).toBeNull()
    expect(rondasConCanchaPropuesta('cancha', [...sinCancha, { ...sinCancha[0], round_number: 2 }], 'leones')).toBeNull()
  })
})
