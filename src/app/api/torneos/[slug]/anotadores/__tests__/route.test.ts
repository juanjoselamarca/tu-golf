/**
 * GET /api/torneos/[slug]/anotadores — el nombre del anotador que no juega (inbox Juanjo 09-dic). Solo para quien
 * administra el torneo; solo las cuentas que ya anotan un grupo de ESE torneo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

let usuario: { id: string } | null = { id: 'org' }
let puede = true
let torneo: { id: string } | null = { id: 't1' }
let grupos = [{ anotador_user_id: 'u-padre' }, { anotador_user_id: 'u-padre' }, { anotador_user_id: 'u-sin-nombre' }]
const pedidosDeNombres: string[][] = []

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: usuario } }) } }),
}))
vi.mock('@/lib/data/tournaments/access', () => ({
  ACCESS_UNAVAILABLE_MESSAGE: 'sin acceso',
  getTournamentAccess: async () => ({ can: () => puede }),
}))
vi.mock('@/lib/data/nombres-de-perfil', () => ({
  nombresDePerfil: async (ids: string[]) => {
    pedidosDeNombres.push(ids)
    return new Map([['u-padre', 'Rodrigo Ossandón']])
  },
}))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: (tabla: string) => {
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = () => q
      q.not = async () => ({ data: tabla === 'tournament_groups' ? grupos : [], error: null })
      q.maybeSingle = async () => ({ data: torneo, error: null })
      return q
    },
  }),
}))

import { GET } from '../route'

const pedir = () => GET({} as never, { params: Promise.resolve({ slug: 'lb-ryder' }) })

beforeEach(() => {
  usuario = { id: 'org' }; puede = true; torneo = { id: 't1' }
  grupos = [{ anotador_user_id: 'u-padre' }, { anotador_user_id: 'u-padre' }, { anotador_user_id: 'u-sin-nombre' }]
  pedidosDeNombres.length = 0
})

describe('GET /api/torneos/[slug]/anotadores', () => {
  it('el organizador recibe el nombre de cada anotador del torneo (una vez por cuenta; sin nombre, no va)', async () => {
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ nombres: { 'u-padre': 'Rodrigo Ossandón' } })
    expect(pedidosDeNombres).toEqual([['u-padre', 'u-sin-nombre']])
  })

  it('sin sesión: 401', async () => {
    usuario = null
    expect((await pedir()).status).toBe(401)
  })

  it('quien no administra el torneo: 403, sin leer nombres', async () => {
    puede = false
    expect((await pedir()).status).toBe(403)
    expect(pedidosDeNombres).toEqual([])
  })

  it('torneo que no existe: 404', async () => {
    torneo = null
    expect((await pedir()).status).toBe(404)
  })
})
