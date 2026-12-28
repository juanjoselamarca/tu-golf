import { describe, it, expect, vi, beforeEach } from 'vitest'

// GET /live (pública, cacheada) en una Timba libre: no viaja el índice ni el hándicap de nadie, ni en gross
// (decisión de Juanjo, 27-oct-2026). En una ronda gross de otro formato, el índice de tarjeta sí viaja.

let formato = 'personalizado'
let extra: Record<string, unknown> = {}

vi.mock('@/utils/supabase/anon', () => ({ createAnonClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/ronda-libre', () => ({
  cargarRondaLibreEnVivo: async () => ({
    status: 'ok',
    ronda: {
      formato_juego: formato,
      modo_juego: 'gross',
      ronda_libre_jugadores: [
        { id: 'j-juan', user_id: null, handicap: 12, scores: { 1: 4 } },
        { id: 'j-pedro', user_id: null, handicap: 18, scores: { 1: 5 } },
      ],
    },
    parMap: { 1: 4 },
    siMap: { 1: 1 },
    courseHcpMap: { 'j-juan': 13, 'j-pedro': 20 },
    courseHcpCompletoMap: { 'j-juan': 13, 'j-pedro': 20 },
    displayHcpMap: { 'j-juan': 13, 'j-pedro': 20 },
    sinIndice: [],
    equipos: [],
    ...extra,
  }),
}))

import { GET } from './route'

const llamar = () => GET(new Request('http://test/api/ronda-libre/ABC123/live'), { params: Promise.resolve({ codigo: 'ABC123' }) })
type Jugador = { handicap: unknown; scores: unknown }

beforeEach(() => { formato = 'personalizado'; extra = {} })

describe('GET /api/ronda-libre/[codigo]/live — Timba libre', () => {
  it('personalizado gross: sin índice de tarjeta ni course handicap de nadie; los golpes sí viajan', async () => {
    const cuerpo = await (await llamar()).json()
    expect(cuerpo.ronda.ronda_libre_jugadores.map((j: Jugador) => j.handicap)).toEqual([null, null])
    expect(cuerpo.courseHcpMap).toEqual({})
    expect(cuerpo.courseHcpCompletoMap).toEqual({})
    expect(cuerpo.displayHcpMap).toEqual({})
    expect(cuerpo.ronda.ronda_libre_jugadores.map((j: Jugador) => j.scores)).toEqual([{ 1: 4 }, { 1: 5 }])
  })

  it('stroke play gross: el índice de tarjeta de los invitados sigue viajando (sin cambios)', async () => {
    formato = 'stroke_play'
    const cuerpo = await (await llamar()).json()
    expect(cuerpo.ronda.ronda_libre_jugadores.map((j: Jugador) => j.handicap)).toEqual([12, 18])
    expect(cuerpo.courseHcpMap).toEqual({ 'j-juan': 13, 'j-pedro': 20 })
  })
})

// Fable #1037 v2-v3: una copa que no pudo armar su neto público por una falla permanente sale solo bruto y NUNCA queda
// en el CDN (el próximo poll reintenta contra la base). Con el torneo leído y sin la marca, la respuesta sí va al CDN.
describe('GET /api/ronda-libre/[codigo]/live — copa en bruto por falla permanente', () => {
  const COPA = {
    formato_juego: 'match_play', modo_juego: 'neto',
    ronda_libre_jugadores: [
      { id: 'j-juan', user_id: 'u1', handicap: 12, handicap_de_inscripcion: true, scores: { 1: 4 } },
      { id: 'j-pedro', user_id: null, handicap: 18, handicap_de_inscripcion: true, scores: { 1: 5 } },
    ],
  }
  it('netoPublicoSinLeer → Cache-Control no-store, solo bruto y sin hándicap de nadie', async () => {
    extra = { ronda: COPA, torneo: null, netoPublicoSinLeer: 'hoyos' }
    const res = await llamar()
    expect(res.headers.get('Cache-Control')).toContain('no-store')
    const cuerpo = await res.json()
    expect(cuerpo.vista.soloBruto).toBe(true)
    expect(cuerpo.courseHcpMap).toEqual({})
    expect(cuerpo.ronda.ronda_libre_jugadores.map((j: Jugador) => j.handicap)).toEqual([null, null])
    expect(cuerpo).not.toHaveProperty('netoPublicoSinLeer')
  })
  it('la misma copa con su neto armado va al CDN (control)', async () => {
    extra = { ronda: COPA, torneo: null }
    const res = await llamar()
    expect(res.headers.get('Cache-Control')).not.toContain('no-store')
    expect((await res.json()).vista.soloBruto).toBe(false)
  })
})

// Stableford con puntos propios: la tabla vive en la tarjeta (`rondas_libres.stableford_points`, copiada del torneo al
// iniciar) y el visor la lee del `ronda` de esta respuesta (`tablaStablefordDeLaRonda`). Si la respuesta la perdiera,
// el en vivo puntuaría con la oficial mientras el scorer y el board del torneo usan la propia.
describe('GET /api/ronda-libre/[codigo]/live — Stableford con puntos propios', () => {
  const PROPIA = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 }
  const ronda = (modo: string, stableford_points: unknown) => ({
    formato_juego: 'stableford', modo_juego: modo, stableford_points,
    ronda_libre_jugadores: [
      { id: 'j-juan', user_id: null, handicap: 12, handicap_de_inscripcion: true, scores: { 1: 4 } },
      { id: 'j-pedro', user_id: null, handicap: 18, handicap_de_inscripcion: true, scores: { 1: 5 } },
    ],
  })
  it.each(['gross', 'neto'])('%s: la tabla de la tarjeta viaja intacta', async (modo) => {
    extra = { ronda: ronda(modo, PROPIA) }
    const cuerpo = await (await llamar()).json()
    expect(cuerpo.ronda.stableford_points).toEqual(PROPIA)
  })
  it('la oficial (null) viaja como null: el visor puntúa con la oficial', async () => {
    extra = { ronda: ronda('neto', null) }
    const cuerpo = await (await llamar()).json()
    expect(cuerpo.ronda.stableford_points).toBeNull()
  })
})
