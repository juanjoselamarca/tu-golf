import { describe, expect, it } from 'vitest'
import {
  TABLA_STABLEFORD_OFICIAL,
  calcularStableford,
  esTablaStablefordValida,
  puntosDeLaTabla,
  puntosStablefordHoyo as puntosNetos,
  sonPuntosOficiales,
} from './stableford-score'
import { calcularResumenRonda, puntosStablefordHoyo } from './scoring'
import { tablaStablefordDelTorneo, tablaParaGuardar, tablaPropiaDelBorrador, juegaConPuntosPropios, conPuntosPropios, tablaStablefordDeLaRonda } from '../formats/tabla-stableford'

/** Tabla propia que se aleja de la oficial en cada escalón: el birdie vale el doble que el par y el bogey nada. */
const PROPIA = { albatross_or_better: 8, eagle: 6, birdie: 4, par: 2, bogey: 0, double_or_worse: 0 } as const
const PROPIA_CRECIENTE = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 } as const

describe('puntosDeLaTabla', () => {
  it('sin tabla = la oficial R&A (regresión exacta)', () => {
    const esperado: Record<number, number> = { [-4]: 5, [-3]: 5, [-2]: 4, [-1]: 3, 0: 2, 1: 1, 2: 0, 5: 0 }
    for (const [diff, pts] of Object.entries(esperado)) expect(puntosDeLaTabla(Number(diff))).toBe(pts)
  })

  it('con tabla propia cada resultado vale lo de la tabla', () => {
    expect(puntosDeLaTabla(-3, PROPIA_CRECIENTE)).toBe(10)
    expect(puntosDeLaTabla(-2, PROPIA_CRECIENTE)).toBe(7)
    expect(puntosDeLaTabla(-1, PROPIA_CRECIENTE)).toBe(5)
    expect(puntosDeLaTabla(0, PROPIA_CRECIENTE)).toBe(3)
    expect(puntosDeLaTabla(1, PROPIA_CRECIENTE)).toBe(1)
    expect(puntosDeLaTabla(3, PROPIA_CRECIENTE)).toBe(0)
  })
})

describe('puntosStablefordHoyo (scoring.ts, desde el bruto)', () => {
  it('sin tabla da lo de siempre y con tabla propia da otro número', () => {
    // Bruto 4 en par 4 con un golpe recibido = birdie neto.
    expect(puntosStablefordHoyo(4, 4, 18, 1, 18)).toBe(3)
    expect(puntosStablefordHoyo(4, 4, 18, 1, 18, PROPIA_CRECIENTE)).toBe(5)
  })

  it('stableford-score.ts (desde el neto) usa la misma tabla', () => {
    expect(puntosNetos(3, 4)).toBe(3)
    expect(puntosNetos(3, 4, PROPIA_CRECIENTE)).toBe(5)
  })
})

describe('calcularStableford / calcularResumenRonda', () => {
  const parMap = { 1: 4, 2: 4, 3: 4 }
  const siMap = { 1: 1, 2: 2, 3: 3 }
  const scores = { 1: 3, 2: 4, 3: 5 } // birdie, par, bogey (sin hándicap)

  it('sin tabla 3+2+1 = 6, con la propia 5+3+1 = 9', () => {
    const base = { scores, roundHoles: 3, parMap, courseHandicap: 0, strokeIndexMap: siMap }
    expect(calcularStableford(base).puntosTotales).toBe(6)
    expect(calcularStableford({ ...base, tabla: PROPIA_CRECIENTE }).puntosTotales).toBe(9)
  })

  it('calcularResumenRonda respeta la tabla', () => {
    const holes = [1, 2, 3].map((n) => ({ numero: n, par: 4, stroke_index: n }))
    const s = { '1': 3, '2': 4, '3': 5 }
    expect(calcularResumenRonda(s, holes, 0, 12, 3).totalStableford).toBe(6)
    expect(calcularResumenRonda(s, holes, 0, 12, 3, PROPIA_CRECIENTE).totalStableford).toBe(9)
  })
})

describe('esTablaStablefordValida', () => {
  it('acepta la oficial y una propia creciente', () => {
    expect(esTablaStablefordValida(TABLA_STABLEFORD_OFICIAL)).toBe(true)
    expect(esTablaStablefordValida(PROPIA_CRECIENTE)).toBe(true)
    // Stableford modificado: negativos en el bogey y el doble.
    expect(esTablaStablefordValida({ albatross_or_better: 8, eagle: 5, birdie: 2, par: 0, bogey: -1, double_or_worse: -3 })).toBe(true)
  })

  it('rechaza lo que el CHECK de la base rechaza', () => {
    expect(esTablaStablefordValida(null)).toBe(false)
    expect(esTablaStablefordValida([])).toBe(false)
    expect(esTablaStablefordValida('x')).toBe(false)
    expect(esTablaStablefordValida(PROPIA)).toBe(false) // bogey = doble: no crece
    expect(esTablaStablefordValida({ ...PROPIA_CRECIENTE, par: 2.5 })).toBe(false)
    expect(esTablaStablefordValida({ ...PROPIA_CRECIENTE, double_or_worse: -100 })).toBe(false)
    expect(esTablaStablefordValida({ ...PROPIA_CRECIENTE, albatross_or_better: 100 })).toBe(false)
    const { eagle: _e, ...sinEagle } = PROPIA_CRECIENTE
    expect(esTablaStablefordValida(sinEagle)).toBe(false)
  })
})

describe('sonPuntosOficiales', () => {
  it('sin tabla o con la oficial, sí; con otra, no', () => {
    expect(sonPuntosOficiales(null)).toBe(true)
    expect(sonPuntosOficiales(undefined)).toBe(true)
    expect(sonPuntosOficiales({ ...TABLA_STABLEFORD_OFICIAL })).toBe(true)
    expect(sonPuntosOficiales(PROPIA_CRECIENTE)).toBe(false)
  })
})

describe('tablaStablefordDelTorneo', () => {
  it('torneo Stableford con tabla válida → la suya', () => {
    expect(tablaStablefordDelTorneo({ formato_juego: 'stableford', stableford_points: PROPIA_CRECIENTE })).toEqual(PROPIA_CRECIENTE)
    expect(tablaStablefordDelTorneo({ format: 'stableford', stableford_points: PROPIA_CRECIENTE })).toEqual(PROPIA_CRECIENTE)
  })

  it('sin columna, null, inválida u otro formato → la oficial', () => {
    expect(tablaStablefordDelTorneo({ formato_juego: 'stableford' })).toBe(TABLA_STABLEFORD_OFICIAL)
    expect(tablaStablefordDelTorneo({ formato_juego: 'stableford', stableford_points: null })).toBe(TABLA_STABLEFORD_OFICIAL)
    expect(tablaStablefordDelTorneo({ formato_juego: 'stableford', stableford_points: PROPIA })).toBe(TABLA_STABLEFORD_OFICIAL)
    expect(tablaStablefordDelTorneo({ formato_juego: 'stroke_play', stableford_points: PROPIA_CRECIENTE })).toBe(TABLA_STABLEFORD_OFICIAL)
    expect(tablaStablefordDelTorneo(null)).toBe(TABLA_STABLEFORD_OFICIAL)
  })

  it('formato_juego manda sobre format (resolveFormatoJuego)', () => {
    expect(tablaStablefordDelTorneo({ formato_juego: 'stroke_play', format: 'stableford', stableford_points: PROPIA_CRECIENTE }))
      .toBe(TABLA_STABLEFORD_OFICIAL)
  })
})

describe('tablaParaGuardar', () => {
  it('guarda solo una tabla propia válida de un Stableford', () => {
    expect(tablaParaGuardar({ format: 'stableford', stableford_config: { points_table: { ...PROPIA_CRECIENTE } } })).toEqual(PROPIA_CRECIENTE)
    expect(tablaParaGuardar({ format: 'stableford', stableford_config: { points_table: { ...TABLA_STABLEFORD_OFICIAL } } })).toBeNull()
    expect(tablaParaGuardar({ format: 'stableford' })).toBeNull()
    expect(tablaParaGuardar({ format: 'stroke_play', stableford_config: { points_table: { ...PROPIA_CRECIENTE } } })).toBeNull()
  })

  it('una tabla inválida no se guarda en silencio: lanza (el validador del borrador debió frenarla)', () => {
    expect(() => tablaParaGuardar({ format: 'stableford', stableford_config: { points_table: { ...PROPIA } } })).toThrow()
  })
})

describe('tablaPropiaDelBorrador / juegaConPuntosPropios', () => {
  it('mientras se escribe una tabla inválida no lanza: devuelve null (cuenta la oficial)', () => {
    expect(tablaPropiaDelBorrador({ format: 'stableford', stableford_config: { points_table: { ...PROPIA } } })).toBeNull()
    expect(tablaPropiaDelBorrador({ format: 'stableford', stableford_config: { points_table: { ...PROPIA_CRECIENTE } } })).toEqual(PROPIA_CRECIENTE)
  })
  it('juegaConPuntosPropios dice sí solo con una tabla propia que el motor aplica', () => {
    expect(juegaConPuntosPropios({ formato_juego: 'stableford', stableford_points: PROPIA_CRECIENTE })).toBe(true)
    expect(juegaConPuntosPropios({ formato_juego: 'stableford', stableford_points: { ...TABLA_STABLEFORD_OFICIAL } })).toBe(false)
    expect(juegaConPuntosPropios({ formato_juego: 'stableford' })).toBe(false)
    expect(juegaConPuntosPropios({ formato_juego: 'stroke_play', stableford_points: PROPIA_CRECIENTE })).toBe(false)
  })
})

describe('conPuntosPropios', () => {
  it('nombra «puntos propios» junto al formato solo si el torneo juega con su tabla', () => {
    expect(conPuntosPropios('Stableford', { formato_juego: 'stableford', stableford_points: PROPIA_CRECIENTE })).toBe('Stableford · puntos propios')
    expect(conPuntosPropios('Stableford', { formato_juego: 'stableford', stableford_points: null })).toBe('Stableford')
    expect(conPuntosPropios('Stableford', { formato_juego: 'stableford' })).toBe('Stableford')
    expect(conPuntosPropios('Stroke Play', { formato_juego: 'stroke_play', stableford_points: PROPIA_CRECIENTE })).toBe('Stroke Play')
  })
})

describe('tablaStablefordDeLaRonda', () => {
  it('la tabla copiada a la ronda manda en Stableford; sin columna, null, inválida u otro formato: la oficial', () => {
    expect(tablaStablefordDeLaRonda({ formato_juego: 'stableford', stableford_points: PROPIA_CRECIENTE })).toEqual(PROPIA_CRECIENTE)
    expect(tablaStablefordDeLaRonda({ formato_juego: 'stableford' })).toEqual(TABLA_STABLEFORD_OFICIAL)
    expect(tablaStablefordDeLaRonda({ formato_juego: 'stableford', stableford_points: null })).toEqual(TABLA_STABLEFORD_OFICIAL)
    expect(tablaStablefordDeLaRonda({ formato_juego: 'stableford', stableford_points: PROPIA })).toEqual(TABLA_STABLEFORD_OFICIAL)
    expect(tablaStablefordDeLaRonda({ formato_juego: 'stroke_play', stableford_points: PROPIA_CRECIENTE })).toEqual(TABLA_STABLEFORD_OFICIAL)
    expect(tablaStablefordDeLaRonda(null)).toEqual(TABLA_STABLEFORD_OFICIAL)
  })
})
