// El adaptador entre el torneo guardado y el config de los tres pasos (PR 11b): ida y vuelta sin perder nada.
import { describe, expect, it } from 'vitest'
import {
  aplicarCambioDeLaEdicion, configDeLaEdicion, edicionDelConfig, hcpPctAlAbrir, type TorneoDeLosPasos,
} from './config-de-la-edicion'

const torneo = (over: Partial<TorneoDeLosPasos> = {}): TorneoDeLosPasos => ({
  name: 'Copa del Club', format: 'stroke_play', modo_juego: 'neto', hcp_pct: 85, hole_count: 9, hoyo_inicio: 1,
  date_start: '2026-12-26', first_tee_time: '08:30', cover_image_url: 'https://x.cl/f.jpg',
  courses: { id: 'c1', nombre: 'C.G. Los Leones' }, ...over,
})

describe('configDeLaEdicion → edicionDelConfig (ida y vuelta)', () => {
  it('lo guardado vuelve igual: nombre, cancha, fecha, primera salida, formato, modo, %, hoyos y portada', () => {
    expect(edicionDelConfig(configDeLaEdicion(torneo()))).toEqual({
      name: 'Copa del Club', courseId: 'c1', dateStart: '2026-12-26', firstTeeTime: '08:30', format: 'stroke_play',
      modo: 'neto', hcpPct: 85, holeCount: 9, hoyoInicio: 1, coverUrl: 'https://x.cl/f.jpg', stablefordPoints: null,
      desempate: 'ultimos_hoyos',
    })
  })

  it('un Match Play guarda NULL: al pasarlo a stroke play parte en «Queda empate», como un torneo nuevo', () => {
    expect(edicionDelConfig(configDeLaEdicion(torneo({ format: 'match_play', desempate: null }))).desempate).toBe('empate')
  })

  it('una ronda con la fecha, la cancha y los hoyos del torneo (lo que pinta PasoCancha)', () => {
    const c = configDeLaEdicion(torneo({ format: 'scramble', hoyo_inicio: 10 }))
    expect(c.rounds).toEqual([{ round_number: 1, date: '2026-12-26', course_id: 'c1', hole_count: 9, hoyo_inicio: 10, tee_assignment_mode: 'per_player' }])
    expect(edicionDelConfig(c)).toMatchObject({ holeCount: 9, hoyoInicio: 10 })
  })

  it('los hoyos como se juegan: un 10 que el formato no juega sale por el 1; 18 nunca por el 10', () => {
    expect(edicionDelConfig(configDeLaEdicion(torneo({ format: 'match_play', hoyo_inicio: 10 })))).toMatchObject({ holeCount: 9, hoyoInicio: 1 })
    expect(edicionDelConfig(configDeLaEdicion(torneo({ hole_count: 18, hoyo_inicio: 10 })))).toMatchObject({ holeCount: 18, hoyoInicio: 1 })
  })

  it('sin cancha, sin fecha, sin portada y sin primera salida: vacíos, nunca inventados', () => {
    const e = edicionDelConfig(configDeLaEdicion(torneo({ courses: null, date_start: null, cover_image_url: null, first_tee_time: null })))
    expect(e).toMatchObject({ courseId: null, dateStart: '', coverUrl: '', firstTeeTime: null })
  })

  it('una primera salida mal formada se lee como sin elegir (la de la app)', () => {
    expect(edicionDelConfig(configDeLaEdicion(torneo({ first_tee_time: '8:30' }))).firstTeeTime).toBeNull()
  })

  it('gross con un % guardado: abre con ese % (volver a neto lo recupera); fuera de las opciones, 100', () => {
    expect(edicionDelConfig(configDeLaEdicion(torneo({ modo_juego: 'gross', hcp_pct: 90 })))).toMatchObject({ modo: 'gross', hcpPct: 90 })
    expect(edicionDelConfig(configDeLaEdicion(torneo({ hcp_pct: 70 }))).hcpPct).toBe(100)
    expect(hcpPctAlAbrir(null)).toBe(100)
  })
})

describe('aplicarCambioDeLaEdicion', () => {
  const c = configDeLaEdicion(torneo())

  it('el selector del % lo cambia', () => {
    expect(edicionDelConfig(aplicarCambioDeLaEdicion(c, { hcp_pct: 95 })).hcpPct).toBe(95)
  })

  it('pasar a gross no pisa el % (crear lo vuelve a 100 en el mismo cambio): neto otra vez lo recupera', () => {
    const gross = aplicarCambioDeLaEdicion(c, { modo: 'gross', hcp_pct: 100 })
    expect(edicionDelConfig(gross)).toMatchObject({ modo: 'gross', hcpPct: 85 })
    expect(edicionDelConfig(aplicarCambioDeLaEdicion(gross, { modo: 'neto' }))).toMatchObject({ modo: 'neto', hcpPct: 85 })
  })

  it('cambiar de formato tampoco lo pisa; los demás campos pasan tal cual', () => {
    const e = edicionDelConfig(aplicarCambioDeLaEdicion(c, { format: 'stableford', hcp_pct: 100 }))
    expect(e).toMatchObject({ format: 'stableford', hcpPct: 85 })
    const r = aplicarCambioDeLaEdicion(c, { name: 'Otra', first_tee_time: '09:00', rounds: [{ ...c.rounds[0], course_id: 'c2', hole_count: 18 }] })
    expect(edicionDelConfig(r)).toMatchObject({ name: 'Otra', firstTeeTime: '09:00', courseId: 'c2', holeCount: 18 })
  })
})

describe('puntos Stableford propios al editar', () => {
  const PROPIA = { albatross_or_better: 10, eagle: 8, birdie: 6, par: 2, bogey: 0, double_or_worse: -1 }

  it('un Stableford con tabla propia abre con ella y la devuelve tal cual', () => {
    const c = configDeLaEdicion(torneo({ format: 'stableford', stableford_points: PROPIA }))
    expect(c.stableford_config?.points_table).toEqual(PROPIA)
    expect(edicionDelConfig(c).stablefordPoints).toEqual(PROPIA)
  })

  it('con la oficial, sin la columna o en otro formato: sin tabla propia (null)', () => {
    expect(configDeLaEdicion(torneo({ format: 'stableford' })).stableford_config).toBeUndefined()
    expect(edicionDelConfig(configDeLaEdicion(torneo({ format: 'stableford', stableford_points: null }))).stablefordPoints).toBeNull()
    expect(edicionDelConfig(configDeLaEdicion(torneo({ stableford_points: PROPIA }))).stablefordPoints).toBeNull()
  })

  it('pasar a stroke play con la tabla puesta: lo que se guarda es la oficial (null)', () => {
    const c = configDeLaEdicion(torneo({ format: 'stableford', stableford_points: PROPIA }))
    expect(edicionDelConfig({ ...c, format: 'stroke_play' }).stablefordPoints).toBeNull()
  })
})
