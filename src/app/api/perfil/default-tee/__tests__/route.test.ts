// POST /api/perfil/default-tee — validación del cuerpo.
//
// Bug que cubre (10-nov-2026): `null` y `[]` son JSON válido, así que pasaban
// el `try { await req.json() }` y `body.color` reventaba en un 500 sin
// mensaje. Un `color` numérico llegaba a `extractTeeColor`, que espera texto.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const getUser = vi.fn()
const update = vi.fn()
const leerPerfil = vi.fn()
const rpc = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser },
    from: () => ({
      update: (v: unknown) => { update(v); return { eq: async () => ({ error: null }) } },
      select: () => ({ eq: () => ({ maybeSingle: leerPerfil, single: leerPerfil }) }),
    }),
    rpc,
  })),
}))
const applyDefaultTeeToRounds = vi.fn()
vi.mock('@/lib/data/recompute-tee-rounds', () => ({ applyDefaultTeeToRounds: (...a: unknown[]) => applyDefaultTeeToRounds(...a) }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: () => ({ allowed: true }),
  rateLimitHeaders: () => ({}),
}))

import { NextRequest } from 'next/server'
import { POST } from '../route'

function req(body: string): NextRequest {
  return new NextRequest('http://x/api/perfil/default-tee', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  getUser.mockResolvedValue({ data: { user: { id: 'u-1' } } })
  leerPerfil.mockResolvedValue({ data: { genero: null }, error: null })
  applyDefaultTeeToRounds.mockResolvedValue(0)
  rpc.mockResolvedValue({ data: null, error: null })
})

describe('POST /api/perfil/default-tee', () => {
  it('cuerpo null, lista o no-JSON → 400 (no 500) y no toca el perfil', async () => {
    for (const body of ['null', '[]', '"azul"', 'no-json']) {
      const res = await POST(req(body))
      expect(res.status, body).toBe(400)
    }
    expect(update).not.toHaveBeenCalled()
  })

  it('color o género que no son texto → 400 o se ignoran, nunca 500', async () => {
    const r1 = await POST(req(JSON.stringify({ color: 5 })))
    expect(r1.status).toBe(400)
    // genero no-texto ya daba 200 antes del fix: esto fija el comportamiento, no el bug.
    const r2 = await POST(req(JSON.stringify({ color: 'azul', genero: 7 })))
    expect(r2.status).toBe(200)
    expect(update).toHaveBeenCalledWith({ default_tee_color: 'azul' })
  })

  it('color y género válidos se guardan', async () => {
    const res = await POST(req(JSON.stringify({ color: 'Blanco', genero: 'f' })))
    expect(res.status).toBe(200)
    expect(update).toHaveBeenCalledWith({ default_tee_color: 'blanco', genero: 'F' })
  })

  // Bug 29-nov-2026: el género del recálculo salía de releer el perfil ignorando el error. Con esa lectura fallando,
  // el recálculo corría sin género aunque el usuario lo acababa de mandar: las tarjetas de canchas con el mismo color
  // para damas y varones quedaban sin rating (el resolver no adivina) y, como la pregunta del tee se hace una sola vez,
  // no se recuperaban nunca.
  it('dorado se guarda; un color sin opción en la pantalla se rechaza nombrando las que hay', async () => {
    expect((await POST(req(JSON.stringify({ color: 'Gold', genero: 'M' })))).status).toBe(200)
    expect(applyDefaultTeeToRounds).toHaveBeenCalledWith(expect.anything(), 'u-1', 'dorado', 'M')
    const verde = await POST(req(JSON.stringify({ color: 'verde', genero: 'M' })))
    expect(verde.status).toBe(400)
    expect((await verde.json()).error).toBe('Elige un color: negro, azul, blanco, dorado o rojo.')
    const rojo = await POST(req(JSON.stringify({ color: 'rojo', genero: 'M' })))
    expect(rojo.status).toBe(400)
    expect((await rojo.json()).error).toBe('El rojo es tee de damas. Elige negro, azul, blanco o dorado.')
  })

  it('el género recién enviado manda en el recálculo aunque la relectura del perfil falle', async () => {
    leerPerfil.mockResolvedValue({ data: null, error: { code: '57014', message: 'timeout' } })
    const res = await POST(req(JSON.stringify({ color: 'rojo', genero: 'F' })))
    expect(res.status).toBe(200)
    expect(applyDefaultTeeToRounds).toHaveBeenCalledWith(expect.anything(), 'u-1', 'rojo', 'F')
  })

  it('sin género en el cuerpo y la relectura falla: no recalcula a ciegas y lo reporta', async () => {
    leerPerfil.mockResolvedValue({ data: null, error: { code: '57014', message: 'timeout' } })
    const res = await POST(req(JSON.stringify({ color: 'rojo' })))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, recomputed: 0 })
    expect(applyDefaultTeeToRounds).not.toHaveBeenCalled()
    expect(captureError).toHaveBeenCalled()
  })

  it('sin género en el cuerpo usa el del perfil', async () => {
    leerPerfil.mockResolvedValue({ data: { genero: 'M' }, error: null })
    await POST(req(JSON.stringify({ color: 'azul' })))
    expect(applyDefaultTeeToRounds).toHaveBeenCalledWith(expect.anything(), 'u-1', 'azul', 'M')
  })

  it('si el re-índice falla se reporta (no se traga en silencio)', async () => {
    applyDefaultTeeToRounds.mockResolvedValue(3)
    rpc.mockResolvedValue({ data: null, error: { code: '57014', message: 'timeout' } })
    const res = await POST(req(JSON.stringify({ color: 'azul', genero: 'M' })))
    expect(res.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('calcular_indice_golfers', { p_user_id: 'u-1' })
    expect(captureError).toHaveBeenCalled()
  })
})
