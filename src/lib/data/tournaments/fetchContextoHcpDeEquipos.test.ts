// Par de la ronda y par de 18 del contexto del handicap de equipo: los dos salen
// de `parDeLaRondaDelTorneo` (una cancha de 9 se recorre dos veces), nunca de
// `courses.par_total` crudo, que en una cancha de 9 es el par de UNA vuelta.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

let hoyos: Array<{ numero: number; par: number }> = []
let parTotalDeLaCancha: number | null = null
let caidaDeHoyos: Error | null = null

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
vi.mock('./leaderboard', () => ({
  fetchCourseHolesOLanza: async () => { if (caidaDeHoyos) throw caidaDeHoyos; return hoyos },
  fetchLegacyHcpContext: async () => ({
    mode: 'whs', tees: 'azul', courseTees: [], hcpPct: 100,
    course: { par_total: parTotalDeLaCancha, slope_rating: 113, course_rating: 72 },
  }),
}))

import { fetchContextoHcpDeEquipos } from './startTournament'

const torneo = { id: 't1', format: null, formato_juego: 'scramble', tees: 'azul', course_name: null, courses: null, hoyo_inicio: 1, modo_juego: null, hcp_pct: null }
const svc = {} as SupabaseClient
// Cancha de 9 hoyos par 35: 4,4,3,5,4,4,3,4,4.
const nueveHoyosPar35 = [4, 4, 3, 5, 4, 4, 3, 4, 4].map((par, i) => ({ numero: i + 1, par }))

beforeEach(() => {
  hoyos = []
  parTotalDeLaCancha = null
  caidaDeHoyos = null
})

describe('fetchContextoHcpDeEquipos', () => {
  it('cancha de 9 (par 35) en un torneo de 9: par de la ronda 35 y par de 18 = dos vueltas (70)', async () => {
    hoyos = nueveHoyosPar35
    parTotalDeLaCancha = 35
    const ctx = await fetchContextoHcpDeEquipos(svc, torneo, { courseId: 'c9', holeCount: 9, date: null })
    expect(ctx?.parTotal).toBe(35)
    expect(ctx?.parDe18Hoyos).toBe(70)
  })

  it('sin catálogo de hoyos: el par de 18 sale de courses.par_total (71)', async () => {
    parTotalDeLaCancha = 71
    const ctx = await fetchContextoHcpDeEquipos(svc, torneo, { courseId: 'c18', holeCount: 9, date: null })
    expect(ctx?.parDe18Hoyos).toBe(71)
  })

  // Ida par 35, vuelta par 37: el contexto dice por qué hoyo sale de verdad y su par, para que editar y colocar en
  // juego midan igual que el inicio (revisión Fable, P0).
  const dieciochoHoyos = [4, 4, 3, 5, 4, 4, 3, 4, 4, 4, 5, 4, 4, 3, 5, 4, 4, 4].map((par, i) => ({ numero: i + 1, par }))

  it('scramble de 9 por el 10: hoyo de salida 10, 9 hoyos y el par de la vuelta (37)', async () => {
    hoyos = dieciochoHoyos
    parTotalDeLaCancha = 72
    const ctx = await fetchContextoHcpDeEquipos(svc, { ...torneo, hoyo_inicio: 10 }, { courseId: 'c18', holeCount: 9, date: null })
    expect(ctx).toMatchObject({ hoyoInicio: 10, holeCount: 9, parTotal: 37, parDe18Hoyos: 72 })
  })

  it('un 10 que no puede salir por el 10 (18 hoyos) sale por el 1: el contexto no lo cree', async () => {
    hoyos = dieciochoHoyos
    parTotalDeLaCancha = 72
    const ctx = await fetchContextoHcpDeEquipos(svc, { ...torneo, hoyo_inicio: 10 }, { courseId: 'c18', holeCount: 18, date: null })
    expect(ctx).toMatchObject({ hoyoInicio: 1, holeCount: 18, parTotal: 72 })
  })

  it('si falla la lectura de los hoyos, lanza: el hándicap del equipo no se arma con un par de respaldo (#1292)', async () => {
    parTotalDeLaCancha = 72
    caidaDeHoyos = new Error('timeout')
    await expect(fetchContextoHcpDeEquipos(svc, torneo, { courseId: 'c18', holeCount: 18, date: null })).rejects.toBe(caidaDeHoyos)
  })

  it('best ball no tiene handicap de equipo: sin contexto', async () => {
    const ctx = await fetchContextoHcpDeEquipos(svc, { ...torneo, formato_juego: 'best_ball' }, { courseId: 'c18', holeCount: 18, date: null })
    expect(ctx).toBeNull()
  })
})
