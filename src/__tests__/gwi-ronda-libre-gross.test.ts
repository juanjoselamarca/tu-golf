/**
 * GWI de ronda libre en Stableford GROSS — revisión Fable del hotfix Los Leones (04-oct-2026).
 *
 * La ruta pasaba `courseHcpMap[j.id]` al marcador del GWI aunque la ronda fuera gross: el panel
 * "probabilidad de ganar" rankeaba con puntos NETOS mientras la tabla mostraba gross.
 * Este test llama a la RUTA real (no reimplementa su cadena) y mira qué handicap le entrega
 * al motor del GWI.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { HOYOS_LEONES, TARJETAS_LEONES } from '@/golf/core/__fixtures__/los-leones'

const ronda = {
  id: 'r1', course_name: 'Club de Golf Los Leones', course_id: 'c1', tees: 'azul', holes: 18, hoyo_inicio: 1,
  modo_juego: 'gross', formato_juego: 'stableford', creador_id: 'u1', admin_user_id: 'u1', recorridos: null,
  ronda_libre_jugadores: [
    { id: 'A', nombre: 'QA_LEONES_A', user_id: null, scores: TARJETAS_LEONES.A, handicap: 18, tees: 'azul' },
    { id: 'D', nombre: 'QA_LEONES_D', user_id: null, scores: TARJETAS_LEONES.D, handicap: null, tees: 'azul' },
  ],
}

/** Cadena PostgREST mínima: cualquier método encadena; `single` y el await resuelven. */
function query(data: unknown) {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'not', 'order', 'limit']) q[m] = () => q
  q.single = async () => ({ data, error: null })
  q.maybeSingle = async () => ({ data, error: null })
  q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: Array.isArray(data) ? data : [], error: null }).then(res)
  return q
}

let visor: { id: string } | null = null
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    from: (t: string) => query(t === 'rondas_libres' ? ronda : []),
    auth: { getUser: async () => ({ data: { user: visor }, error: null }) },
  }),
}))
vi.mock('@/lib/data/course-holes', () => ({ fetchHoyosDeLaRondaLibre: async () => HOYOS_LEONES }))
vi.mock('@/lib/data/ronda-libre', () => ({
  courseHandicapsDeRonda: async () => ({ courseHcpMap: { A: 23, D: 0 }, indexByJugador: { A: 18, D: 0 }, sinIndice: new Set(['D']) }),
}))
const llamadas: Array<{ courseHcp: number; totalStableford?: number }> = []
vi.mock('@/golf/stats/gwi', async (orig) => {
  const real = await orig<typeof import('@/golf/stats/gwi')>()
  return {
    ...real,
    marcadorEnCursoGWI: (input: Parameters<typeof real.marcadorEnCursoGWI>[0]) => {
      const out = real.marcadorEnCursoGWI(input)
      llamadas.push({ courseHcp: input.courseHcp, totalStableford: out.totalStableford })
      return out
    },
  }
})

import { GET } from '@/app/api/gwi/ronda-libre/[codigo]/route'

describe('GET /api/gwi/ronda-libre — Stableford gross', () => {
  beforeEach(() => { llamadas.length = 0 })

  it('el motor del GWI recibe handicap 0 en gross (A con CH 23 no recibe golpes)', async () => {
    await GET(new Request('http://x/api/gwi/ronda-libre/QA'), { params: Promise.resolve({ codigo: 'QA' }) })
    expect(llamadas.length).toBe(2)
    expect(llamadas.map(l => l.courseHcp)).toEqual([0, 0])
  })

  // La tarjeta de un torneo con puntos propios trae su tabla (`rondas_libres.stableford_points`): el GWI de esa ronda
  // cuenta con ella, como su tabla. Una tabla que da 10 más que la oficial en cada resultado suma 180 más en 18 hoyos.
  it('con la tabla de la tarjeta, el marcador del GWI cuenta con ella', async () => {
    await GET(new Request('http://x/api/gwi/ronda-libre/QA'), { params: Promise.resolve({ codigo: 'QA' }) })
    const oficial = llamadas.map(l => l.totalStableford ?? 0)
    llamadas.length = 0
    const r = ronda as typeof ronda & { stableford_points?: unknown }
    r.stableford_points = { albatross_or_better: 15, eagle: 14, birdie: 13, par: 12, bogey: 11, double_or_worse: 10 }
    try {
      await GET(new Request('http://x/api/gwi/ronda-libre/QA'), { params: Promise.resolve({ codigo: 'QA' }) })
      expect(llamadas.map(l => l.totalStableford)).toEqual(oficial.map(p => p + 180))
    } finally {
      delete r.stableford_points
    }
  })

  it('en neto el motor sigue recibiendo el course handicap y D, sin índice, no participa (visor con sesión: sin sesión, la regla canónica no publica el GWI neto)', async () => {
    ronda.modo_juego = 'neto'
    visor = { id: 'u-visor' }
    try {
      await GET(new Request('http://x/api/gwi/ronda-libre/QA'), { params: Promise.resolve({ codigo: 'QA' }) })
      expect(llamadas.map(l => l.courseHcp)).toEqual([23])
    } finally {
      ronda.modo_juego = 'gross'
      visor = null
    }
  })
})
