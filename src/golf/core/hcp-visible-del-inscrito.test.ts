import { describe, it, expect } from 'vitest'
import { hcpVisibleDelInscrito, indiceDesdeHcpVisibleDelInscrito, type InscritoParaHcp } from './hcp-visible-del-inscrito'
import { computePlayerCourseHcp, type TournamentForCourseHcp } from './compute-player-course-hcp'
import { courseHandicapDeScoring } from './hole-scoring'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

// Los Leones (orden de magnitud FedeGolf): dos tees de varones y la cancha de respaldo.
const TEES: CourseTeeRow[] = [
  { id: 'azul', nombre: 'Azul', rating: 72.4, slope: 131, yardaje_total: 6600, genero: 'M' },
  { id: 'blanco', nombre: 'Blanco', rating: 70.6, slope: 127, yardaje_total: 6200, genero: 'M' },
]
const TORNEO: TournamentForCourseHcp = { tees: 'Azul', courses: { par_total: 72, slope_rating: 125, course_rating: 71 } }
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

  it('nunca partido en 2: un torneo de 9 hoyos muestra el mismo HCP de 18', () => {
    // La función no recibe los hoyos del torneo a propósito: siempre mide a 18.
    expect(hcpVisibleDelInscrito(8.5, enBlanco, TORNEO, TEES, [])).toBe(computePlayerCourseHcp({ ...enBlanco, handicap_at_registration: 8.5 }, TORNEO, TEES, 72, 18))
  })

  it('sin índice o sin cancha no inventa un número', () => {
    expect(hcpVisibleDelInscrito(null, enAzul, TORNEO, TEES, [])).toBeNull()
    expect(hcpVisibleDelInscrito(10, enAzul, { tees: 'Azul', courses: null }, TEES, [])).toBeNull()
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
    const torneo: TournamentForCourseHcp = { tees: null, courses: { par_total: 72, slope_rating: 125, course_rating: 71 } }
    const i = indiceDesdeHcpVisibleDelInscrito(15, sinTee, torneo, [], [])!
    expect(hcpVisibleDelInscrito(i, sinTee, torneo, [], [])).toBe(15)
  })

  it('HCP no entero, fuera de alcance o sin cancha → null', () => {
    expect(indiceDesdeHcpVisibleDelInscrito(10.5, enAzul, TORNEO, TEES, [])).toBeNull()
    expect(indiceDesdeHcpVisibleDelInscrito(200, enAzul, TORNEO, TEES, [])).toBeNull()
    expect(indiceDesdeHcpVisibleDelInscrito(10, enAzul, { tees: 'Azul', courses: null }, TEES, [])).toBeNull()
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
    expect(hcpVisibleDelInscrito(10, enAzul, { tees: 'Azul', courses: null }, TEES, [])).toBeNull()
  })
})
