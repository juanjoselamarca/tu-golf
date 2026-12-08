/**
 * GET /api/gwi/torneo/[slug] — mismo contrato que la ronda libre: GWI calculado
 * en el servidor, sin inputs privados para nadie. Sólo Supabase es falso.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase, HUELLAS_PRIVADAS, CLAVES_PRIVADAS } from './fake-supabase'

let cliente: ReturnType<typeof fakeSupabase>
vi.mock('@/utils/supabase/server', () => ({ createClient: vi.fn(async () => cliente) }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
vi.mock('@/lib/supabaseAdmin', async () => {
  const { fakeAccessDb } = await import('@/lib/data/tournaments/__fixtures__/tournament-access')
  return { createAdminClient: () => fakeAccessDb(accessDb) }
})

import { GET } from '@/app/api/gwi/torneo/[slug]/route'
import type { FakeAccessDb } from '@/lib/data/tournaments/__fixtures__/tournament-access'

let accessDb: FakeAccessDb = { owners: { t1: 'u-org' } }

const ORGANIZADOR = 'u-org'
const JUG_A = 'u-a'
const JUG_B = 'u-b'
const hoyos = (n: number, golpes: number) => Array.from({ length: n }, (_, i) => ({ hole_number: i + 1, gross_score: golpes }))

const TORNEO = {
  id: 't1', name: 'Copa', hole_count: 18, total_rounds: 1, date_start: null, course_id: null, tees: null,
  hcp_calc_mode: null, modo_juego: 'gross', formato_juego: 'stroke_play', format: null,
  organizer_id: ORGANIZADOR, courses: null,
}
const jugador = (id: string, userId: string | null, nombre: string, golpes: number, hcp: number) => ({
  id, user_id: userId, handicap_at_registration: hcp, tee_id: null, genero: null,
  profiles: { name: nombre, indice: hcp }, categories: null,
  rounds: [{ id: `r-${id}`, status: 'in_progress', round_number: 1, total_gross: 0, hole_scores: hoyos(9, golpes) }],
})
const TABLAS = {
  tournaments: TORNEO,
  players: [jugador('p1', JUG_A, 'Ana', 4, 8), jugador('p2', JUG_B, 'Bea', 5, 14)],
  historical_rounds: Array.from({ length: 25 }, () => [JUG_A, JUG_B].map(user_id => ({
    user_id, total_gross: HUELLAS_PRIVADAS.totalGross, course_name: null, holes_played: 18, scores: null,
  }))).flat(),
  player_patterns: [{ user_id: JUG_B, pattern_type: 'back_nine_collapse', confidence: HUELLAS_PRIVADAS.confianzaPatron, metadata: { diff: 4 } }],
}

const pedir = (slug = 'copa') => GET(new Request(`http://localhost/api/gwi/torneo/${slug}`), { params: Promise.resolve({ slug }) })

beforeEach(() => {
  vi.clearAllMocks()
  accessDb = { owners: { t1: ORGANIZADOR }, members: [{ tournament_id: 't1', user_id: 'u-admin', role: 'admin' }] }
})

describe('GET /api/gwi/torneo/[slug] — contrato GWIResponse', () => {
  it('participante: resultados calculados, sin inputs privados en ningún campo', async () => {
    cliente = fakeSupabase(TABLAS, JUG_A)
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    const texto = await res.text()
    const json = JSON.parse(texto)
    expect(Object.keys(json).sort()).toEqual(['formatoJuego', 'jugadores', 'modoJuego', 'results', 'totalHoyos'])
    expect(json.jugadores).toEqual([
      { id: 'p1', nombre: 'Ana', hoyosCompletados: 9 },
      { id: 'p2', nombre: 'Bea', hoyosCompletados: 9 },
    ])
    expect(json.results).toHaveLength(2)
    expect(json.results[0].breakdown.historico).toEqual({ usado: true })
    expect(texto).not.toMatch(CLAVES_PRIVADAS)
    expect(texto).not.toContain(HUELLAS_PRIVADAS.historicalAvg)
    expect(texto).not.toContain(String(HUELLAS_PRIVADAS.totalGross))
    expect(texto).not.toContain(String(HUELLAS_PRIVADAS.confianzaPatron))
    const limites = cliente.llamadas.filter(l => l.tabla === 'historical_rounds' && l.metodo === 'limit')
    expect(limites.map(l => l.args[0])).toEqual([1000])
  })

  it('espectador: sin historia y sin consultar el historial', async () => {
    cliente = fakeSupabase(TABLAS, null)
    const res = await pedir()
    const texto = await res.text()
    expect(res.status).toBe(200)
    expect(texto).not.toMatch(CLAVES_PRIVADAS)
    for (const r of JSON.parse(texto).results) expect(r.breakdown.historico).toEqual({ usado: false })
    expect(cliente.consultas).not.toContain('historical_rounds')
    expect(cliente.consultas).not.toContain('player_patterns')
  })

  it('máscara por visor: el rival (Bea, con patrón) sale enmascarado; la fila propia completa', async () => {
    cliente = fakeSupabase(TABLAS, JUG_A)
    const { results } = await (await pedir()).json()
    const ana = results.find((r: { id: string }) => r.id === 'p1')
    const bea = results.find((r: { id: string }) => r.id === 'p2')
    expect(ana.breakdown.historico).toEqual({ usado: true })
    expect(['up', 'down', 'stable']).toContain(ana.tendencia)
    expect(bea.breakdown).toMatchObject({ historico: { usado: false }, cancha: { usado: false }, patrones: { alerta: false } })
    expect(bea.tendencia).toBeNull()
    expect(bea.narrativa).not.toMatch(/Patrón/)
  })

  it('máscara por visor: Bea sí ve SU alerta de patrón', async () => {
    cliente = fakeSupabase(TABLAS, JUG_B)
    const { results } = await (await pedir()).json()
    const bea = results.find((r: { id: string }) => r.id === 'p2')
    const ana = results.find((r: { id: string }) => r.id === 'p1')
    expect(bea.breakdown).toMatchObject({ historico: { usado: true }, patrones: { alerta: true } })
    expect(['up', 'down', 'stable']).toContain(bea.tendencia)
    expect(ana.breakdown).toMatchObject({ historico: { usado: false }, patrones: { alerta: false } })
    expect(ana.tendencia).toBeNull()
  })

  it('organizador que no juega: participa (el cálculo usa historial) pero no tiene fila propia → todo enmascarado', async () => {
    cliente = fakeSupabase(TABLAS, ORGANIZADOR)
    const { results } = await (await pedir()).json()
    expect(cliente.consultas).toContain('historical_rounds')
    for (const r of results) {
      expect(r.tendencia).toBeNull()
      expect(r.breakdown).toMatchObject({ historico: { usado: false }, cancha: { usado: false }, patrones: { alerta: false } })
    }
  })

  it('a tournament admin who does not play takes part like the owner', async () => {
    cliente = fakeSupabase(TABLAS, 'u-admin')
    expect((await pedir()).status).toBe(200)
    expect(cliente.consultas).toContain('historical_rounds')
  })

  it('a signed-in stranger is a spectator: no history read', async () => {
    cliente = fakeSupabase(TABLAS, 'u-stranger')
    expect((await pedir()).status).toBe(200)
    expect(cliente.consultas).not.toContain('historical_rounds')
  })

  it('a failed access read answers 503 (private), never computes as a spectator', async () => {
    accessDb = { error: { message: 'timeout' } }
    cliente = fakeSupabase(TABLAS, ORGANIZADOR)
    const res = await pedir()
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'api.gwi.torneo.acceso' }))
  })

  it('espectador anónimo: todas las filas enmascaradas', async () => {
    cliente = fakeSupabase(TABLAS, null)
    const { results } = await (await pedir()).json()
    for (const r of results) {
      expect(r.tendencia).toBeNull()
      expect(r.narrativa).not.toMatch(/Patrón/)
      expect(r.breakdown).toMatchObject({ historico: { usado: false }, cancha: { usado: false }, patrones: { alerta: false } })
    }
  })

  it('participante con un inscrito sin cuenta (user_id null): ni null en las queries ni datos privados para él', async () => {
    const CARO = jugador('p3', null, 'Caro', 6, 20)
    cliente = fakeSupabase({ ...TABLAS, players: [...TABLAS.players, CARO] }, JUG_A)
    const res = await pedir()
    expect(res.status).toBe(200)
    const { results } = await res.json()
    // (a) Las queries privadas filtran por usuario sin incluir null.
    const filtros = cliente.llamadas.filter(l =>
      (l.tabla === 'historical_rounds' || l.tabla === 'player_patterns') && l.metodo === 'in' && l.args[0] === 'user_id')
    expect(filtros.length).toBeGreaterThan(0)
    for (const f of filtros) {
      expect(f.args[1]).not.toContain(null)
      expect([...(f.args[1] as unknown[])].sort()).toEqual([JUG_A, JUG_B].sort())
    }
    // (b) Caro: sin tendencia publicada y sin historial.
    const caro = results.find((r: { id: string }) => r.id === 'p3')
    expect(caro.tendencia).toBeNull()
    expect(caro.breakdown.historico).toEqual({ usado: false })
    expect(caro.breakdown.patrones).toEqual({ alerta: false })
    // (c) Ana sigue viendo su fila completa.
    const ana = results.find((r: { id: string }) => r.id === 'p1')
    expect(ana.breakdown.historico).toEqual({ usado: true })
    expect(['up', 'down', 'stable']).toContain(ana.tendencia)
  })

  it('torneo sin jugadores → respuesta vacía con el mismo contrato', async () => {
    cliente = fakeSupabase({ ...TABLAS, players: [] }, JUG_A)
    const json = await (await pedir()).json()
    expect(json).toEqual({ results: [], jugadores: [], totalHoyos: 18, modoJuego: 'gross', formatoJuego: 'stroke_play' })
  })

  it('torneo inexistente → 404 privado', async () => {
    cliente = fakeSupabase({ ...TABLAS, tournaments: null }, JUG_A)
    const res = await pedir('nada')
    expect(res.status).toBe(404)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('error inesperado → 500 y captureError', async () => {
    cliente = { ...fakeSupabase(TABLAS, JUG_A), from: () => { throw new Error('caída') } } as never
    const res = await pedir()
    expect(res.status).toBe(500)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'api.gwi.torneo' }))
  })
})
