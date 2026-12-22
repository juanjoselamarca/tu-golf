import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resolverHandicapDeJuego } from '@/golf/core/playing-handicap'
import type { CourseData } from '@/golf/core/course-handicap'
import { hcpDeJuegoDeLosInscritos, type InscritoParaHcpDeJuego, type TorneoParaHcpDeJuego } from './hcp-de-juego-del-match'

/**
 * C.G. Los Leones, tarjeta del club (la que usa el LB Open): ratings de prod (10-dic). El número esperado se calcula
 * APARTE, con `resolverHandicapDeJuego` (la fuente del handicap que puntúa la tarjeta, `courseHandicapsDeRonda`) sobre
 * los ratings escritos a mano: si el panel tomara otro tee, otra mitad, otro par o otro %, no coincide.
 */
const CANCHA = 'leones'
const TEES = [
  { id: 'blanco', course_id: CANCHA, nombre: 'blanco', genero: 'M', rating: 71.6, slope: 129, yardaje_total: 6200,
    front_course_rating: 36.2, front_slope_rating: 128, back_course_rating: 35.6, back_slope_rating: 131 },
  { id: 'rojo', course_id: CANCHA, nombre: 'rojo', genero: 'F', rating: 74.8, slope: 131, yardaje_total: 5400,
    front_course_rating: 37.7, front_slope_rating: 128, back_course_rating: 37.1, back_slope_rating: 133 },
]
const PARES = [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4]
const TABLAS: Record<string, Array<Record<string, unknown>>> = {
  courses: [{ id: CANCHA, nombre: 'C.G. Los Leones', fedegolf_club_id: null, par_total: 72, slope_rating: 129, course_rating: 71.6 }],
  course_tees: TEES,
  course_holes: PARES.map((par, i) => ({ course_id: CANCHA, numero: i + 1, par, stroke_index: i + 1, recorrido: null })),
}

/** Supabase falso que filtra de verdad (`eq`, `ilike` de prefijo, `in`, `limit`): el tee se busca por nombre como en prod. */
function supabaseDeLosLeones(): SupabaseClient {
  const consulta = (filas: Array<Record<string, unknown>>) => {
    let rs = filas
    const q = {
      select: () => q,
      order: () => q,
      eq: (c: string, v: unknown) => { rs = rs.filter((r) => r[c] === v); return q },
      ilike: (c: string, p: string) => { rs = rs.filter((r) => String(r[c]).toLowerCase().startsWith(p.replace(/%$/, '').toLowerCase())); return q },
      in: (c: string, vs: unknown[]) => { rs = rs.filter((r) => vs.includes(r[c])); return q },
      limit: (n: number) => { rs = rs.slice(0, n); return q },
      maybeSingle: async () => ({ data: rs[0] ?? null, error: null }),
      then: (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: rs, error: null }).then(ok),
    }
    return q
  }
  return { from: (t: string) => consulta(TABLAS[t] ?? []) } as unknown as SupabaseClient
}

const torneo = (over: Partial<TorneoParaHcpDeJuego> = {}): TorneoParaHcpDeJuego => ({
  tees: 'blanco', hoyo_inicio: 1, hcp_pct: null, modo_juego: 'neto', formato_juego: 'match_play', format: 'match_play',
  hcp_calc_mode: 'whs', course_id: CANCHA, hole_count: 9, date_start: null, ...over,
})
const inscrito = (id: string, indice: number | null, over: Partial<InscritoParaHcpDeJuego> = {}): InscritoParaHcpDeJuego => ({
  id, user_id: `u-${id}`, handicap_at_registration: indice, profiles: null, tee_id: null, genero: 'M', categories: null, ...over,
})
const dama = (id: string, indice: number | null) => inscrito(id, indice, { genero: 'F', tee_id: 'rojo' })

const IDA_BLANCO: CourseData = { slope: 128, courseRating: 36.2, par: 36, is9Hole: true }
const IDA_ROJO: CourseData = { slope: 128, courseRating: 37.7, par: 36, is9Hole: true }
const DIECIOCHO_BLANCO: CourseData = { slope: 129, courseRating: 71.6, par: 72 }
const DIECIOCHO_ROJO: CourseData = { slope: 131, courseRating: 74.8, par: 72 }

async function hcp(t: TorneoParaHcpDeJuego, inscritos: InscritoParaHcpDeJuego[]) {
  const mapa = await hcpDeJuegoDeLosInscritos(supabaseDeLosLeones(), t, inscritos)
  return Object.fromEntries([...(mapa ?? new Map())].map(([id, v]) => [id, v]))
}

describe('hcpDeJuegoDeLosInscritos: lo que muestra Grupos es lo que puntúa la tarjeta del match', () => {
  it('copa de 9 por la ida, al 100 %: varón en blanco y dama en rojo, con el rating de 9 de SU tee', async () => {
    const r = await hcp(torneo(), [inscrito('v', 14), dama('d', 25.3)])
    expect(r.v).toEqual({ hcp: resolverHandicapDeJuego(14, IDA_BLANCO, 9, 100), sinIndice: false })
    expect(r.d).toEqual({ hcp: resolverHandicapDeJuego(25.3, IDA_ROJO, 9, 100), sinIndice: false })
    expect([r.v.hcp, r.d.hcp]).toEqual([8, 16])
  })

  it('match play de 9 con «salida por el 10» guardada: la tarjeta sale por el 1 (`hoyoDeSalidaEfectivo`) y mide la ida', async () => {
    const r = await hcp(torneo({ hoyo_inicio: 10 }), [inscrito('v', 14)])
    expect(r.v.hcp).toBe(resolverHandicapDeJuego(14, IDA_BLANCO, 9, 100))
  })

  it('18 hoyos al 85 %: varón, dama y un HCP plus, con un solo redondeo (WHS 6.2a)', async () => {
    const r = await hcp(torneo({ hole_count: 18, hcp_pct: 85 }), [inscrito('v', 20.4), dama('d', 25.3), inscrito('plus', -2.1)])
    expect(r.v.hcp).toBe(resolverHandicapDeJuego(20.4, DIECIOCHO_BLANCO, 18, 85))
    expect(r.d.hcp).toBe(resolverHandicapDeJuego(25.3, DIECIOCHO_ROJO, 18, 85))
    expect(r.plus.hcp).toBe(resolverHandicapDeJuego(-2.1, DIECIOCHO_BLANCO, 18, 85))
    expect(r.plus.hcp).toBeLessThan(0)
    // El % sí llega: al 100 % el mismo varón da otro número.
    const al100 = await hcp(torneo({ hole_count: 18, hcp_pct: 100 }), [inscrito('v', 20.4)])
    expect(al100.v.hcp).not.toBe(r.v.hcp)
  })

  it('sin índice juega con 0 (lo que hace la tarjeta) y se marca; con índice en su perfil, juega con ese (el inicio se lo completa)', async () => {
    const r = await hcp(torneo(), [inscrito('sin', null), inscrito('perfil', null, { profiles: { indice: 9 } })])
    expect(r.sin).toEqual({ hcp: resolverHandicapDeJuego(0, IDA_BLANCO, 9, 100), sinIndice: true })
    expect(r.perfil).toEqual({ hcp: resolverHandicapDeJuego(9, IDA_BLANCO, 9, 100), sinIndice: false })
  })

  it('el tee de la categoría manda igual que en la tarjeta', async () => {
    const r = await hcp(torneo(), [inscrito('d', 25.3, { genero: 'F', categories: { default_tee_color: 'Rojo', gender: 'F' } })])
    expect(r.d.hcp).toBe(resolverHandicapDeJuego(25.3, IDA_ROJO, 9, 100))
  })

  it('no aplica (null) en gross, fuera de match play o en raw: no se muestra un HCP que no es el que se juega', async () => {
    const db = supabaseDeLosLeones()
    expect(await hcpDeJuegoDeLosInscritos(db, torneo({ modo_juego: 'gross' }), [inscrito('v', 14)])).toBeNull()
    expect(await hcpDeJuegoDeLosInscritos(db, torneo({ formato_juego: 'stroke_play', format: 'stroke_play' }), [inscrito('v', 14)])).toBeNull()
    expect(await hcpDeJuegoDeLosInscritos(db, torneo({ hcp_calc_mode: 'raw' }), [inscrito('v', 14)])).toBeNull()
  })
})
