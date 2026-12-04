import { describe, it, expect } from 'vitest'
import { indiceDesdeCourseHandicap } from './indice-desde-course-handicap'
import { courseHandicapDeLaCancha, courseHandicapDeLaCanchaSinRedondear, type CourseData } from './course-handicap'
import { HANDICAP_INDEX_MAX, HANDICAP_INDEX_MIN } from '@/golf/handicap-index-range'

// Tees reales de Los Leones (orden de magnitud FedeGolf) y casos extremos de slope/CR.
const TEES: Array<[string, CourseData]> = [
  ['azul varones', { slope: 131, courseRating: 72.4, par: 72 }],
  ['blanco varones', { slope: 127, courseRating: 70.6, par: 72 }],
  ['rojo damas', { slope: 128, courseRating: 73.9, par: 72 }],
  ['slope 113 CR=par', { slope: 113, courseRating: 72, par: 72 }],
  ['slope 155', { slope: 155, courseRating: 76.5, par: 72 }],
  ['slope 55', { slope: 55, courseRating: 66, par: 70 }],
]

describe('indiceDesdeCourseHandicap', () => {
  it('slope 113 y CR = par: el HCP es el índice redondeado; la inversa da el entero', () => {
    const c = TEES[3][1]
    expect(indiceDesdeCourseHandicap(10, c)).toBe(10)
    expect(indiceDesdeCourseHandicap(0, c)).toBe(0)
    expect(indiceDesdeCourseHandicap(-2, c)).toBe(-2)
  })

  it('ejemplo a mano (azul): HCP 24 → índice cuya fórmula exacta queda más cerca de 24', () => {
    const c = TEES[0][1]
    const i = indiceDesdeCourseHandicap(24, c)!
    // 24 = i × 131/113 + 0,4 → i = 23,6 × 113/131 ≈ 20,36 → 20,4 (que da 24,05)
    expect(i).toBe(20.4)
    expect(courseHandicapDeLaCancha(i, c)).toBe(24)
  })

  for (const [nombre, c] of TEES) {
    describe(nombre, () => {
      const chMin = courseHandicapDeLaCancha(HANDICAP_INDEX_MIN, c)!
      const chMax = courseHandicapDeLaCancha(HANDICAP_INDEX_MAX, c)!

      it('ida y vuelta: todo HCP alcanzable vuelve igual y con 1 decimal', () => {
        let vueltas = 0
        for (let ch = chMin; ch <= chMax; ch++) {
          const i = indiceDesdeCourseHandicap(ch, c)
          // Con pasos de 0,1 en el índice el HCP avanza a lo más 0,14 por paso: todo entero del rango se alcanza.
          expect(i, `HCP ${ch}`).not.toBeNull()
          if (i == null) continue
          vueltas++
          expect(courseHandicapDeLaCancha(i, c)! + 0).toBe(ch)
          expect(Math.round(i * 10) / 10 + 0).toBe(i + 0)
          expect(i).toBeGreaterThanOrEqual(HANDICAP_INDEX_MIN)
          expect(i).toBeLessThanOrEqual(HANDICAP_INDEX_MAX)
        }
        expect(vueltas).toBe(chMax - chMin + 1)
      })

      it('es el más cercano: ningún otro índice con el mismo HCP queda más cerca del HCP sin redondear', () => {
        for (let ch = chMin; ch <= chMax; ch += 3) {
          const i = indiceDesdeCourseHandicap(ch, c)
          if (i == null) continue
          const dist = (x: number) => Math.abs(courseHandicapDeLaCanchaSinRedondear(x, c)! - ch)
          for (let d = HANDICAP_INDEX_MIN * 10; d <= HANDICAP_INDEX_MAX * 10; d++) {
            const x = d / 10
            if (courseHandicapDeLaCancha(x, c) === ch) expect(dist(i)).toBeLessThanOrEqual(dist(x) + 1e-9)
          }
        }
      })

      it('índice → HCP → índice: el índice vuelve a uno que da el mismo HCP, a menos de un tramo', () => {
        for (let d = HANDICAP_INDEX_MIN * 10; d <= HANDICAP_INDEX_MAX * 10; d += 7) {
          const indice = d / 10
          const ch = courseHandicapDeLaCancha(indice, c)!
          const vuelta = indiceDesdeCourseHandicap(ch, c)!
          expect(courseHandicapDeLaCancha(vuelta, c)! + 0).toBe(ch + 0)
          expect(Math.abs(vuelta - indice)).toBeLessThanOrEqual((113 / c.slope) + 0.1)
        }
      })

      it('fuera del rango WHS no inventa un índice', () => {
        expect(indiceDesdeCourseHandicap(chMax + 5, c)).toBeNull()
        expect(indiceDesdeCourseHandicap(chMin - 5, c)).toBeNull()
      })
    })
  }

  it('9 hoyos: usa la escala de 9 de la ida canónica y vuelve igual', () => {
    const c9: CourseData = { slope: 131, courseRating: 36.2, par: 36, is9Hole: true }
    for (let ch = 0; ch <= 25; ch++) {
      const i = indiceDesdeCourseHandicap(ch, c9)
      if (i == null) continue
      expect(courseHandicapDeLaCancha(i, c9)! + 0).toBe(ch)
    }
  })

  it('sin datos de cancha, con rating no creíble o con un HCP no entero: null', () => {
    expect(indiceDesdeCourseHandicap(10, null)).toBeNull()
    expect(indiceDesdeCourseHandicap(10, { slope: 0, courseRating: 0, par: 72 })).toBeNull()
    expect(indiceDesdeCourseHandicap(10, { slope: 131, courseRating: 40, par: 72 })).toBeNull()
    expect(indiceDesdeCourseHandicap(10.5, TEES[0][1])).toBeNull()
    expect(indiceDesdeCourseHandicap(Number.NaN, TEES[0][1])).toBeNull()
  })
})
