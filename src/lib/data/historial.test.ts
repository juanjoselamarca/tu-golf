/**
 * Capa de datos de /perfil/historial.
 *
 * Pines críticos:
 *  - fetchHistorialRounds: columnas de SELECT_COLUMNS, error → loadError (no throw).
 *  - fetchHistorialStats: paginación de course_holes ORDENADA por
 *    (course_id, numero) — clave única, fix #254 — y loop hasta página corta.
 */
import { describe, it, expect, vi } from 'vitest'
import { fetchHistorialRounds, fetchHistorialStats, fetchRondasNormalizadas, SELECT_COLUMNS, OR_EXCLUDE_FEDEGOLF } from './historial'

vi.mock('@/lib/error-tracking', () => ({
  captureError: vi.fn(async () => {}),
}))

function mockSupabase(handlers: unknown) {
  return handlers as never
}

describe('SELECT_COLUMNS', () => {
  it('incluye formato_juego y modo_juego (badges del historial) y par_per_hole', () => {
    for (const col of ['formato_juego', 'modo_juego', 'par_per_hole', 'excluded_from_handicap', 'diferencial']) {
      expect(SELECT_COLUMNS).toContain(col)
    }
  })
})

describe('fetchHistorialRounds', () => {
  it('devuelve rondas con loadError=false en el camino feliz', async () => {
    const supabase = {
      from: () => ({
        select: (cols: string) => {
          expect(cols).toBe(SELECT_COLUMNS)
          return {
            eq: (col: string, val: string) => {
              expect(col).toBe('user_id')
              expect(val).toBe('u1')
              return {
                or: (filter: string) => {
                  expect(filter).toBe(OR_EXCLUDE_FEDEGOLF)
                  return {
                    order: ordenRondas({ data: [{ id: 'r1', course_name: 'X' }], error: null }),
                  }
                },
              }
            },
          }
        },
      }),
    }
    const res = await fetchHistorialRounds(mockSupabase(supabase), 'u1')
    expect(res.loadError).toBe(false)
    expect(res.rounds).toHaveLength(1)
  })

  it('error de query → rounds vacío + loadError=true (la UI pinta retry, no rompe)', async () => {
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            or: () => ({
              order: ordenRondas({ data: null, error: { message: 'boom' } }),
            }),
          }),
        }),
      }),
    }
    const res = await fetchHistorialRounds(mockSupabase(supabase), 'u1')
    expect(res).toEqual({ rounds: [], loadError: true })
  })
})

/**
 * Mock de `.order(...)` de historical_rounds: exige el desempate determinista con su
 * dirección (played_at DESC, created_at DESC NULLS LAST, id DESC) y después resuelve con `.limit()` o con await directo.
 */
function ordenRondas(res: unknown) {
  const cols: Array<[string, unknown]> = []
  const fin = () => {
    expect(cols).toEqual([
      ['played_at', { ascending: false }],
      ['created_at', { ascending: false, nullsFirst: false }],
      ['id', { ascending: false }],
    ])
    return res
  }
  const chain = {
    order: (col: string, opts?: unknown) => { cols.push([col, opts]); return chain },
    limit: async () => fin(),
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(fin).then(ok, ko),
  }
  return chain.order
}

describe('fetchHistorialStats', () => {
  /** Mock: rondas + courses ok; course_holes con paginación configurable. */
  function buildSupabase(opts: {
    holePages: Array<Array<{ course_id: string; numero: number; par: number }>>
    roundsError?: boolean
  }) {
    const holeOrderCalls: string[][] = []
    const holeRangeCalls: Array<[number, number]> = []
    const holeInCalls: string[][] = []
    let pageIdx = 0

    const supabase = {
      from: (table: string) => {
        if (table === 'historical_rounds') {
          return {
            select: () => ({
              eq: () => ({
                or: () => ({
                order: ordenRondas(opts.roundsError
                  ? { data: null, error: { message: 'boom' } }
                  : {
                      data: [{
                        id: 'r1', course_name: 'Club A', course_id: 'cA',
                        played_at: '2026-05-01', scores: [3, 4, 5], total_gross: 12,
                        holes_played: 3, import_source: null,
                      }],
                      error: null,
                    }),
                }),
              }),
            }),
          }
        }
        if (table === 'courses') {
          return {
            select: async () => ({ data: [{ id: 'cA', nombre: 'Club A' }], error: null }),
          }
        }
        if (table === 'profiles') {
          // Género del jugador para elegir su ficha VARONES/DAMAS (leerGeneroDelPerfil).
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { genero: 'M' }, error: null }) }) }) }
        }
        // course_holes — registra orden y rangos para pinear el fix #254
        const orders: string[] = []
        const chain = {
          select: () => chain,
          in: (_col: string, ids: string[]) => { holeInCalls.push([...ids]); return chain },
          order: (col: string) => { orders.push(col); return chain },
          range: async (from: number, to: number) => {
            holeOrderCalls.push([...orders])
            holeRangeCalls.push([from, to])
            const data = opts.holePages[pageIdx] ?? []
            pageIdx++
            return { data, error: null }
          },
        }
        return chain
      },
    }
    return { supabase, holeOrderCalls, holeRangeCalls, holeInCalls }
  }

  it('pagina course_holes ordenando por (course_id, numero) — clave única, fix #254', async () => {
    // Página llena (1000) → pide la siguiente; corta → termina.
    const fullPage = Array.from({ length: 1000 }, (_, i) => ({
      course_id: 'cZ', numero: (i % 18) + 1, par: 4,
    }))
    const lastPage = [
      { course_id: 'cA', numero: 1, par: 4 },
      { course_id: 'cA', numero: 2, par: 4 },
      { course_id: 'cA', numero: 3, par: 5 },
    ]
    const { supabase, holeOrderCalls, holeRangeCalls } = buildSupabase({ holePages: [fullPage, lastPage] })

    const stats = await fetchHistorialStats(mockSupabase(supabase), 'u1')

    expect(holeRangeCalls).toEqual([[0, 999], [1000, 1999]])
    for (const orders of holeOrderCalls) {
      expect(orders).toEqual(['course_id', 'numero']) // determinista — NO solo numero
    }
    // La ronda 3,4,5 contra pares 4,4,5: birdie + par + par
    expect(stats).not.toBeNull()
    expect(stats!.totalBirdies).toBe(1)
    expect(stats!.totalPars).toBe(2)
  })

  it('error en rondas → null (el route responde 500, la página cae al cálculo local)', async () => {
    const { supabase } = buildSupabase({ holePages: [[]], roundsError: true })
    const stats = await fetchHistorialStats(mockSupabase(supabase), 'u1')
    expect(stats).toBeNull()
  })

  it('fetchRondasNormalizadas: error → null, nunca [] (la UI no debe decir "aún no tienes rondas")', async () => {
    const { supabase } = buildSupabase({ holePages: [[]], roundsError: true })
    expect(await fetchRondasNormalizadas(mockSupabase(supabase), 'u1')).toBeNull()
  })

  it('fetchRondasNormalizadas: devuelve las rondas con pares reales por posición', async () => {
    const { supabase } = buildSupabase({ holePages: [[
      { course_id: 'cA', numero: 1, par: 4 },
      { course_id: 'cA', numero: 2, par: 4 },
      { course_id: 'cA', numero: 3, par: 5 },
    ]] })
    const rondas = await fetchRondasNormalizadas(mockSupabase(supabase), 'u1')
    expect(rondas).toHaveLength(1)
    expect(rondas![0].pares).toEqual([4, 4, 5])
    expect(rondas![0].fueraDePromedios).toBe('parcial')
  })

  it('acota course_holes a las canchas de las rondas del usuario (.in course_id), no todo el catálogo', async () => {
    const { supabase, holeInCalls } = buildSupabase({
      holePages: [[{ course_id: 'cA', numero: 1, par: 4 }, { course_id: 'cA', numero: 2, par: 4 }, { course_id: 'cA', numero: 3, par: 5 }]],
    })
    const stats = await fetchHistorialStats(mockSupabase(supabase), 'u1')
    // La ronda es en cA (course_id directo + name-match 'Club A'→cA) → solo se
    // piden los hoyos de cA, no una paginación de TODO course_holes.
    expect(holeInCalls).toEqual([['cA']])
    // Y la paridad de stats se mantiene (birdie + par + par con pares 4,4,5).
    expect(stats!.totalBirdies).toBe(1)
    expect(stats!.totalPars).toBe(2)
  })
})
