import { describe, it, expect } from 'vitest'
import { indiceParaHcpVisible } from './indice-desde-course-handicap'
import { resolverCourseHandicap, resolverCourseHandicapDisplay, type CourseData } from './course-handicap'

// Los Leones azul (course_tees reales): 18h slope 136 / CR 73,3 / par 72; front-9 slope 132 / CR 37,2 / par 36.
const AZUL_18: CourseData = { slope: 136, courseRating: 73.3, par: 72 }
const AZUL_9: CourseData = { slope: 132, courseRating: 37.2, par: 36, is9Hole: true }
// Rojo damas de Los Leones: 74,8 / 131 / par 72.
const ROJO_18: CourseData = { slope: 131, courseRating: 74.8, par: 72 }
// Rating fuera de escala (Río Blanco: par 35, rating 55): el motor lo descarta y lo visible es el índice.
const RATING_MALO: CourseData = { slope: 120, courseRating: 55, par: 35 }

const CASOS: Array<[string, CourseData | null, CourseData | null]> = [
  ['18 hoyos azul', AZUL_18, null],
  ['18 hoyos rojo damas', ROJO_18, null],
  ['9 hoyos (lo visible es el de 18 del mismo tee)', AZUL_9, AZUL_18],
  ['9 hoyos de un nueve de 27 (sin dato de 18): lo visible es el índice', AZUL_9, null],
  ['sin datos de cancha', null, null],
  ['rating no creíble', RATING_MALO, null],
]

describe('indiceParaHcpVisible: el HCP escrito a mano es el que se ve', () => {
  for (const [nombre, cd, cd18] of CASOS) {
    it(`${nombre}: todo HCP alcanzable vuelve exacto`, () => {
      const alcanzables = new Set<number>()
      for (let d = -100; d <= 540; d++) alcanzables.add(resolverCourseHandicapDisplay(d / 10, cd, cd18) + 0) // sin «-0»
      for (const hcp of alcanzables) {
        const indice = indiceParaHcpVisible(hcp, cd, cd18)
        expect(indice, `HCP ${hcp}`).not.toBeNull()
        expect(resolverCourseHandicapDisplay(indice!, cd, cd18) + 0).toBe(hcp)
      }
    })
  }

  it('sin cancha creíble el índice es el HCP', () => {
    expect(indiceParaHcpVisible(18, null, null)).toBe(18)
    expect(indiceParaHcpVisible(18, RATING_MALO, null)).toBe(18)
  })

  it('un HCP fuera del alcance del rango WHS no tiene índice', () => {
    expect(indiceParaHcpVisible(90, AZUL_18, null)).toBeNull()
    expect(indiceParaHcpVisible(14.5, AZUL_18, null)).toBeNull()
  })

  it('9 hoyos: los golpes salen del índice derivado con la fórmula de 9 (no de la mitad del escrito)', () => {
    const indice = indiceParaHcpVisible(15, AZUL_9, AZUL_18)!
    expect(resolverCourseHandicapDisplay(indice, AZUL_9, AZUL_18)).toBe(15)
    expect(resolverCourseHandicap(indice, AZUL_9)).toBe(resolverCourseHandicap(indice, AZUL_9, 9))
  })
})
