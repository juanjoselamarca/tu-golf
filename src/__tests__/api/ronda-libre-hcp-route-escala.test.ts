/**
 * GET /api/ronda-libre/[codigo]/hcp — escala del HCP visible sin leer (Fable #1031, 3ª vuelta).
 * Con una falla permanente la carga sigue con la columna HCP a 18 (`escalaDelHcpSinLeer`): la ruta privada no puede
 * responder como si esa escala fuera la buena. Devuelve los datos (el neto no depende de la escala) con la marca, para
 * que el visor relea con backoff.
 */
import { describe, it, expect, vi } from 'vitest'

const cargar = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: 'u-visor' } }, error: null }) } })),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/indices-de-perfil-lectura', () => ({ leerIndicesDelCliente: vi.fn(() => null) }))
vi.mock('@/lib/data/ronda-libre', () => ({ cargarRondaLibreEnVivo: (...a: unknown[]) => cargar(...a) }))

import { GET } from '@/app/api/ronda-libre/[codigo]/hcp/route'

const pedir = () => GET(new Request('http://localhost/api/ronda-libre/ABC123/hcp'), { params: Promise.resolve({ codigo: 'ABC123' }) })
const cargaOk = (escalaDelHcpSinLeer?: boolean) => ({
  status: 'ok',
  ronda: { formato_juego: 'match_play', ronda_libre_jugadores: [{ id: 'j1', user_id: 'u1', handicap: 12.7 }, { id: 'j2', user_id: 'u2', handicap: 17.8 }] },
  parMap: {}, siMap: {},
  courseHcpMap: { j1: 7, j2: 10 }, courseHcpCompletoMap: { j1: 7, j2: 10 }, displayHcpMap: { j1: 14, j2: 20 }, sinIndice: [],
  equipos: [], torneo: null,
  ...(escalaDelHcpSinLeer === undefined ? {} : { escalaDelHcpSinLeer }),
})

describe('GET /api/ronda-libre/[codigo]/hcp — escala del HCP visible', () => {
  it('escala sin leer → 200 privado con los datos del neto y la marca (el visor relee)', async () => {
    cargar.mockResolvedValueOnce(cargaOk(true))
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    const json = await res.json()
    expect(json.escalaDelHcpSinLeer).toBe(true)
    expect(json.courseHcpMap).toEqual({ j1: 7, j2: 10 }) // lo que puntúa viaja igual: el neto no se bloquea
  })

  it('escala leída → la marca va en false', async () => {
    cargar.mockResolvedValueOnce(cargaOk())
    expect((await (await pedir()).json()).escalaDelHcpSinLeer).toBe(false)
  })
})
