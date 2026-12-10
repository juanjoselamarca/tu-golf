import { describe, it, expect } from 'vitest'
import { datoDeHandicapDelInscrito, hcpDeJuegoDelInscrito, hcpVisibleDelInscrito, indiceDesdeHcpVisibleDelInscrito, type InscritoParaHcp, type TorneoParaHcpVisible } from './hcp-visible-del-inscrito'
import { resolveScoringCourseHcp } from './compute-player-course-hcp'
import { computePlayerCourseHcp } from './compute-player-course-hcp'
import { ESCALA_DE_18, escalaDelHcpVisible } from '@/golf/torneo/hcp-visible-del-torneo'
import { courseHandicapDeScoring } from './hole-scoring'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

// Los Leones (orden de magnitud FedeGolf): dos tees de varones y la cancha de respaldo.
const TEES: CourseTeeRow[] = [
  { id: 'azul', nombre: 'Azul', rating: 72.4, slope: 131, yardaje_total: 6600, genero: 'M' },
  { id: 'blanco', nombre: 'Blanco', rating: 70.6, slope: 127, yardaje_total: 6200, genero: 'M' },
]
const TORNEO: TorneoParaHcpVisible = { tees: 'Azul', courses: { par_total: 72, slope_rating: 125, course_rating: 71 }, escala: ESCALA_DE_18 }
const enAzul: InscritoParaHcp = { tee_id: 'azul', categories: null, genero: 'M' }
const enBlanco: InscritoParaHcp = { tee_id: 'blanco', categories: null, genero: 'M' }

describe('hcpVisibleDelInscrito', () => {
  it('es el HCP de 18 hoyos del motor con su tee (azul: 20,4 → 24)', () => {
    expect(hcpVisibleDelInscrito(20.4, enAzul, TORNEO, TEES, [])).toBe(24)
    expect(hcpVisibleDelInscrito(20.4, enAzul, TORNEO, TEES, [])).toBe(computePlayerCourseHcp({ ...enAzul, handicap_at_registration: 20.4 }, TORNEO, TEES, 72, 18))
  })

  it('el tee manda: el mismo índice da otro HCP en blanco', () => {
    expect(hcpVisibleDelInscrito(20.4, enBlanco, TORNEO, TEES, [])).not.toBe(hcpVisibleDelInscrito(20.4, enAzul, TORNEO, TEES, []))
  })

  it('fuera de las copas de 9, la escala es 18: un stroke play de 9 hoyos muestra el HCP de 18', () => {
    expect(escalaDelHcpVisible({ hole_count: 9, formato_juego: 'stroke_play' })).toEqual(ESCALA_DE_18)
    expect(hcpVisibleDelInscrito(8.5, enBlanco, TORNEO, TEES, [])).toBe(computePlayerCourseHcp({ ...enBlanco, handicap_at_registration: 8.5 }, TORNEO, TEES, 72, 18))
  })

  it('sin índice o sin cancha no inventa un número', () => {
    expect(hcpVisibleDelInscrito(null, enAzul, TORNEO, TEES, [])).toBeNull()
    expect(hcpVisibleDelInscrito(10, enAzul, { tees: 'Azul', courses: null, escala: ESCALA_DE_18 }, TEES, [])).toBeNull()
  })
})

describe('indiceDesdeHcpVisibleDelInscrito', () => {
  it('ida y vuelta exacta en cada tee para todo HCP alcanzable', () => {
    for (const inscrito of [enAzul, enBlanco]) {
      const min = hcpVisibleDelInscrito(-10, inscrito, TORNEO, TEES, [])!
      const max = hcpVisibleDelInscrito(54, inscrito, TORNEO, TEES, [])!
      for (let hcp = min; hcp <= max; hcp++) {
        const indice = indiceDesdeHcpVisibleDelInscrito(hcp, inscrito, TORNEO, TEES, [])
        expect(indice, `HCP ${hcp} en ${inscrito.tee_id}`).not.toBeNull()
        expect(hcpVisibleDelInscrito(indice!, inscrito, TORNEO, TEES, [])).toBe(hcp)
        expect(Math.round(indice! * 10) / 10).toBe(indice)
      }
    }
  })

  it('azul, HCP 24 → índice 20,4 (centro del tramo)', () => {
    expect(indiceDesdeHcpVisibleDelInscrito(24, enAzul, TORNEO, TEES, [])).toBe(20.4)
  })

  it('sin tee con rating cae a la cancha, igual que el motor', () => {
    const sinTee: InscritoParaHcp = { tee_id: null, categories: null, genero: 'M' }
    const torneo: TorneoParaHcpVisible = { tees: null, courses: { par_total: 72, slope_rating: 125, course_rating: 71 }, escala: ESCALA_DE_18 }
    const i = indiceDesdeHcpVisibleDelInscrito(15, sinTee, torneo, [], [])!
    expect(hcpVisibleDelInscrito(i, sinTee, torneo, [], [])).toBe(15)
  })

  it('HCP no entero, fuera de alcance o sin cancha → null', () => {
    expect(indiceDesdeHcpVisibleDelInscrito(10.5, enAzul, TORNEO, TEES, [])).toBeNull()
    expect(indiceDesdeHcpVisibleDelInscrito(200, enAzul, TORNEO, TEES, [])).toBeNull()
    expect(indiceDesdeHcpVisibleDelInscrito(10, enAzul, { tees: 'Azul', courses: null, escala: ESCALA_DE_18 }, TEES, [])).toBeNull()
  })
})

describe('el par de 18 es el del motor, no la ficha de la cancha', () => {
  // Ficha dice 72; el catálogo de hoyos suma 71 (un par 5 que en el catálogo es par 4). El scorer reparte contra 71.
  const CATALOGO = Array.from({ length: 18 }, (_, k) => ({ numero: k + 1, par: k === 0 ? 3 : 4 }))
  const motor = (indice: number) => courseHandicapDeScoring({
    mode: 'whs', player: { ...enAzul, handicap_at_registration: indice }, tournament: TORNEO, courseTees: TEES,
    courseHoles: CATALOGO, holeCount: 18, hcpPct: 100,
  })

  it('el HCP visible es el que reparte el motor con el catálogo', () => {
    for (const indice of [-2.3, 0, 8.5, 20.4, 36.1]) {
      expect(hcpVisibleDelInscrito(indice, enAzul, TORNEO, TEES, CATALOGO), 'índice ' + indice).toBe(motor(indice))
    }
  })

  it('el HCP escrito vuelve a salir del motor con el índice guardado', () => {
    for (let hcp = 0; hcp <= 40; hcp++) {
      const indice = indiceDesdeHcpVisibleDelInscrito(hcp, enAzul, TORNEO, TEES, CATALOGO)!
      expect(motor(indice), 'HCP ' + hcp).toBe(hcp)
    }
  })

  it('el catálogo cambia el número respecto de la ficha (si no, este test no prueba nada)', () => {
    expect(hcpVisibleDelInscrito(20.4, enAzul, TORNEO, TEES, CATALOGO)).not.toBe(hcpVisibleDelInscrito(20.4, enAzul, TORNEO, TEES, []))
  })

  it('sin catálogo ni ficha no inventa', () => {
    expect(hcpVisibleDelInscrito(10, enAzul, { tees: 'Azul', courses: null, escala: ESCALA_DE_18 }, TEES, [])).toBeNull()
  })
})

// Datos REALES de «C.G. Los Leones - Los Leones» (course b1b6ba60, base de prod y de pruebas, 8-dic-2026), par 36 + 36.
// Tee blanco varones: 18h 71,6/129 · ida 36,2/128 · vuelta 35,6/131. Tee azul: ida 37,2/132 · vuelta 36,5/142.
describe('copas de 9 hoyos del LB Open (excepción Juanjo 8-dic): HCP de los 9 que se juegan', () => {
  const LEONES_TEES: CourseTeeRow[] = [
    { id: 'blanco', nombre: 'blanco', rating: 71.6, slope: 129, yardaje_total: 6200, genero: 'M',
      front_course_rating: 36.2, front_slope_rating: 128, back_course_rating: 35.6, back_slope_rating: 131 },
    { id: 'azul', nombre: 'azul', rating: 73.3, slope: 136, yardaje_total: 6600, genero: 'M',
      front_course_rating: 37.2, front_slope_rating: 132, back_course_rating: 36.5, back_slope_rating: 142 },
  ] as CourseTeeRow[]
  const LEONES_CATALOGO = Array.from({ length: 18 }, (_, k) => ({ numero: k + 1, par: [4, 4, 3, 5, 4, 4, 3, 5, 4][k % 9] }))
  const cancha = { par_total: 72, slope_rating: 129, course_rating: 71.6 }
  const ryder: TorneoParaHcpVisible = { tees: 'blanco', courses: cancha, escala: escalaDelHcpVisible({ hole_count: 9, formato_juego: 'match_play', hoyo_inicio: 1 }) }
  const padreHijo: TorneoParaHcpVisible = { tees: 'blanco', courses: cancha, escala: escalaDelHcpVisible({ hole_count: 9, formato_juego: 'scramble', hoyo_inicio: 10 }) }
  /** WHS 9 hoyos a mano: round((Índice/2) × Slope_9/113 + (CR_9 − Par_9)). */
  const aMano = (indice: number, slope9: number, cr9: number, par9: number) => Math.round((indice / 2) * slope9 / 113 + (cr9 - par9))

  it('las escalas: Ryder sale por la ida, Padre-Hijo por la vuelta', () => {
    expect(ryder.escala).toEqual({ hoyos: 9, hoyoInicio: 1 })
    expect(padreHijo.escala).toEqual({ hoyos: 9, hoyoInicio: 10 })
  })

  it('blanco, índice 14,0: ida 8 y vuelta 8, cada uno con su nueve', () => {
    // ida: 7 × 128/113 + (36,2 − 36) = 8,129 → 8 · vuelta: 7 × 131/113 + (35,6 − 36) = 7,715 → 8
    expect(hcpVisibleDelInscrito(14, enBlanco, ryder, LEONES_TEES, LEONES_CATALOGO)).toBe(aMano(14, 128, 36.2, 36))
    expect(hcpVisibleDelInscrito(14, enBlanco, ryder, LEONES_TEES, LEONES_CATALOGO)).toBe(8)
    expect(hcpVisibleDelInscrito(14, enBlanco, padreHijo, LEONES_TEES, LEONES_CATALOGO)).toBe(aMano(14, 131, 35.6, 36))
  })

  it('ida y vuelta usan cada una su nueve (azul, índice 4,0: ida 4, vuelta 3)', () => {
    // ida: 2 × 132/113 + (37,2 − 36) = 3,536 → 4 · vuelta: 2 × 142/113 + (36,5 − 36) = 3,013 → 3
    expect(hcpVisibleDelInscrito(4, enAzul, ryder, LEONES_TEES, LEONES_CATALOGO)).toBe(4)
    expect(hcpVisibleDelInscrito(4, enAzul, padreHijo, LEONES_TEES, LEONES_CATALOGO)).toBe(3)
    // Y en todo el rango, la fórmula a mano con el nueve que se juega.
    for (let indice = 0; indice <= 36; indice += 0.7) {
      const i = Math.round(indice * 10) / 10
      expect(hcpVisibleDelInscrito(i, enAzul, ryder, LEONES_TEES, LEONES_CATALOGO), 'ida ' + i).toBe(aMano(i, 132, 37.2, 36))
      expect(hcpVisibleDelInscrito(i, enAzul, padreHijo, LEONES_TEES, LEONES_CATALOGO), 'vuelta ' + i).toBe(aMano(i, 142, 36.5, 36))
    }
  })

  it('no es el de 18 partido en 2 (blanco, índice 25,3: 18h 29 → 14,5; ida 15)', () => {
    const de18 = hcpVisibleDelInscrito(25.3, enBlanco, { ...ryder, escala: ESCALA_DE_18 }, LEONES_TEES, LEONES_CATALOGO)!
    expect(de18).toBe(Math.round(25.3 * 129 / 113 + (71.6 - 72)))
    expect(hcpVisibleDelInscrito(25.3, enBlanco, ryder, LEONES_TEES, LEONES_CATALOGO)).toBe(aMano(25.3, 128, 36.2, 36))
  })

  it('es el MISMO número con que el motor reparte los golpes del nueve', () => {
    for (const [torneo, hoyoInicio] of [[ryder, 1], [padreHijo, 10]] as const) {
      for (const indice of [0, 5.4, 12.8, 20.4, 30.1]) {
        const motor = courseHandicapDeScoring({
          mode: 'whs', player: { ...enBlanco, handicap_at_registration: indice }, tournament: torneo, courseTees: LEONES_TEES,
          courseHoles: LEONES_CATALOGO, holeCount: 9, hcpPct: 100, hoyoInicio,
        })
        expect(hcpVisibleDelInscrito(indice, enBlanco, torneo, LEONES_TEES, LEONES_CATALOGO), `${hoyoInicio} ${indice}`).toBe(motor + 0)
      }
    }
  })

  it('escribir el HCP de 9 da un índice que vuelve exacto a ese HCP en el motor', () => {
    for (const torneo of [ryder, padreHijo]) {
      for (let hcp = 0; hcp <= 18; hcp++) {
        const indice = indiceDesdeHcpVisibleDelInscrito(hcp, enBlanco, torneo, LEONES_TEES, LEONES_CATALOGO)
        expect(indice, 'HCP ' + hcp).not.toBeNull()
        expect(hcpVisibleDelInscrito(indice!, enBlanco, torneo, LEONES_TEES, LEONES_CATALOGO)).toBe(hcp)
      }
    }
  })
})

describe('hcpDeJuegoDelInscrito: el HCP con que juega su match (inbox Juanjo 10-dic e9ac46ab)', () => {
  const LEONES_TEES: CourseTeeRow[] = [
    { id: 'blanco', nombre: 'blanco', rating: 71.6, slope: 129, yardaje_total: 6200, genero: 'M',
      front_course_rating: 36.2, front_slope_rating: 128, back_course_rating: 35.6, back_slope_rating: 131 },
  ] as CourseTeeRow[]
  const CATALOGO = Array.from({ length: 18 }, (_, k) => ({ numero: k + 1, par: [4, 4, 3, 5, 4, 4, 3, 5, 4][k % 9] }))
  const cancha = { par_total: 72, slope_rating: 129, course_rating: 71.6 }
  const escala = escalaDelHcpVisible({ hole_count: 9, formato_juego: 'match_play', hoyo_inicio: 1 })
  const ryder = { tees: 'blanco', courses: cancha, escala, hcp_calc_mode: 'whs', hcp_pct: 100, modo_juego: 'neto', formato_juego: 'match_play' }

  it('al 100 % es el HCP visible de la copa (el del nueve, nunca el de 18 / 2)', () => {
    for (const indice of [0, 4.2, 14, 25.3, 36]) {
      expect(hcpDeJuegoDelInscrito(indice, enBlanco, ryder, LEONES_TEES, CATALOGO)).toBe(hcpVisibleDelInscrito(indice, enBlanco, ryder, LEONES_TEES, CATALOGO))
    }
    expect(hcpDeJuegoDelInscrito(14, enBlanco, ryder, LEONES_TEES, CATALOGO)).toBe(8)
  })

  it('con porcentaje es el gate del scorer (`resolveScoringCourseHcp`), no el visible', () => {
    const al75 = { ...ryder, hcp_pct: 75 }
    const jugador = { ...enBlanco, handicap_at_registration: 25.3 }
    expect(hcpDeJuegoDelInscrito(25.3, enBlanco, al75, LEONES_TEES, CATALOGO))
      .toBe(resolveScoringCourseHcp('whs', jugador, al75, LEONES_TEES, 36, 9, 75, 'front'))
    expect(hcpDeJuegoDelInscrito(25.3, enBlanco, al75, LEONES_TEES, CATALOGO))
      .not.toBe(hcpVisibleDelInscrito(25.3, enBlanco, al75, LEONES_TEES, CATALOGO))
  })

  it('raw: lo inscrito es el HCP (sin cancha también); sin dato, null', () => {
    const raw = { ...ryder, hcp_calc_mode: 'raw', courses: null }
    expect(hcpDeJuegoDelInscrito(12, enBlanco, raw, [], [])).toBe(12)
    expect(hcpDeJuegoDelInscrito(null, enBlanco, ryder, LEONES_TEES, CATALOGO)).toBeNull()
    expect(hcpDeJuegoDelInscrito(10, enBlanco, { ...ryder, courses: null }, LEONES_TEES, [])).toBeNull()
  })
})

describe('datoDeHandicapDelInscrito', () => {
  it('WHS: el índice inscrito y, sin él, el del perfil; raw: solo lo inscrito', () => {
    expect(datoDeHandicapDelInscrito({ handicap_at_registration: 8.1, profiles: { indice: 5 } }, 'whs')).toBe(8.1)
    expect(datoDeHandicapDelInscrito({ handicap_at_registration: null, profiles: { indice: 5 } }, 'whs')).toBe(5)
    expect(datoDeHandicapDelInscrito({ handicap_at_registration: null, profiles: { indice: 5 } }, 'raw')).toBeNull()
    expect(datoDeHandicapDelInscrito({ handicap_at_registration: 0, profiles: null }, 'raw')).toBe(0)
  })
})
