import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ usuario: null as { id: string } | null, rol: 'user', leer: vi.fn(), guardar: vi.fn(), inserts: [] as unknown[] }))
// El guard es el de verdad (`isAdmin`): acá solo se pone quién tiene la sesión y su rol en `profiles`.
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: m.usuario } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: m.rol } }) }) }) }),
  }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({ from: () => ({ insert: async (fila: unknown) => { m.inserts.push(fila); return { error: null } } }) }),
}))
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
vi.mock('@/lib/data/interruptores', () => ({ leerInterruptor: m.leer, guardarInterruptor: m.guardar }))

import { GET, POST } from './route'

const post = (body: unknown) => POST(new Request('http://x/api/admin/interruptores', {
  method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
}))
const PEDIDO = { clave: 'pantalla_nueva_ronda', valor: 'a_pedido' }

beforeEach(() => {
  m.usuario = { id: 'admin-1' }
  m.rol = 'admin'
  m.inserts.length = 0
  m.leer.mockReset().mockResolvedValue('todos')
  m.guardar.mockReset().mockResolvedValue(undefined)
  captureError.mockReset()
})

describe('/api/admin/interruptores — solo admin', () => {
  it.each([
    ['sin sesión', null, 'admin'],
    ['con sesión pero sin ser admin', { id: 'u1' }, 'user'],
  ])('%s: 403, no lee ni cambia nada', async (_, usuario, rol) => {
    m.usuario = usuario
    m.rol = rol
    expect((await post(PEDIDO)).status).toBe(403)
    expect((await GET()).status).toBe(403)
    expect(m.guardar).not.toHaveBeenCalled()
    expect(m.leer).not.toHaveBeenCalled()
  })
})

describe('POST /api/admin/interruptores', () => {
  it('un admin lo cambia y queda registrado quién fue', async () => {
    const res = await post(PEDIDO)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(PEDIDO)
    expect(m.guardar.mock.calls).toEqual([['pantalla_nueva_ronda', 'a_pedido']])
    expect(m.inserts).toEqual([{ event_type: 'admin_action', user_id: 'admin-1', event_data: { action: 'cambiar_interruptor', entity: 'interruptores', details: PEDIDO } }])
  })

  it.each([
    ['valor inválido', { clave: 'pantalla_nueva_ronda', valor: 'encendido' }],
    ['sin valor', { clave: 'pantalla_nueva_ronda' }],
    ['clave desconocida', { clave: 'otra', valor: 'todos' }],
    ['clave heredada de Object', { clave: 'toString', valor: 'todos' }],
    ['cuerpo nulo', null],
    ['cuerpo que no es JSON', '{'],
  ])('%s: 400 y no cambia nada', async (_, body) => {
    expect((await post(body)).status).toBe(400)
    expect(m.guardar).not.toHaveBeenCalled()
  })

  it('si la base no lo guarda: 500 y reportado', async () => {
    m.guardar.mockRejectedValue({ code: '57014' })
    expect((await post(PEDIDO)).status).toBe(500)
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('con la migración sin aplicar lo dice, sin reportarlo como error', async () => {
    m.guardar.mockRejectedValue({ code: 'PGRST205' })
    const res = await post(PEDIDO)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'Falta aprobar la migración.' })
    expect(captureError).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/interruptores', () => {
  it('devuelve el valor puesto, sin caché', async () => {
    const res = await GET()
    expect(await res.json()).toEqual({ pantalla_nueva_ronda: 'todos' })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('si no se puede leer, falla: el panel no muestra un estado inventado', async () => {
    m.leer.mockRejectedValue({ code: '57014' })
    expect((await GET()).status).toBe(500)
  })
})
