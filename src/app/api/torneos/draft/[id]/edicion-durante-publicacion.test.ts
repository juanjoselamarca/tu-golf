import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'
import { createInitialConfig } from '@/lib/draft/initial-config'

// Carrera: la edición lee el borrador en 'draft' y, antes de guardar, otro organizador aprieta Publicar (pasa a
// 'creating' sin cambiar `version`). El guardado no puede tocar esa fila: responde 409 y el borrador queda igual.

const DRAFT = '22222222-2222-4222-8222-222222222222'
type Fila = Record<string, unknown>
let fila: Fila
let publicarEntreMedio = true

/** Un `tournament_drafts` de una fila que aplica de verdad los `.eq()` de cada consulta. */
function tabla(nombre: string) {
  if (nombre !== 'tournament_drafts') return { insert: async () => ({ error: null }) }
  let cambio: Fila | null = null
  const filtros: Array<[string, unknown]> = []
  const q = {
    select: () => q,
    update: (c: Fila) => { cambio = c; return q },
    eq: (col: string, v: unknown) => { filtros.push([col, v]); return q },
    single: async () => {
      if (!filtros.every(([col, v]) => fila[col] === v)) return { data: null, error: { code: 'PGRST116' } }
      if (cambio) { Object.assign(fila, cambio); return { data: { ...fila }, error: null } }
      const leida = { ...fila }
      if (publicarEntreMedio) fila.status = 'creating'
      return { data: leida, error: null }
    },
  }
  return q
}

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: '11111111-1111-4111-8111-111111111111' } } }) },
    from: (n: string) => tabla(n),
  }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
vi.mock('@/lib/draft/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }) }))
vi.mock('@/lib/draft/ai-cost-tracker', () => ({ logAiCall: vi.fn(), getMonthlyAiCostUsd: async () => 0, shouldAlarm: () => false }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/ai', () => ({
  callLLM: async () => ({ text: '{"config_partial":{"name":"Editado"},"explanation":"ok"}', tokensIn: 1, tokensOut: 1, latencyMs: 1 }),
  AllProvidersFailedError: class extends Error {},
}))
vi.mock('@/golf/billing/require-feature', () => ({ checkFeatureAccess: async () => ({ allowed: true }), rechazoDeFeature: () => null }))

import { PATCH } from './route'
import { POST as asistente } from './assistant/route'

const ctx = { params: Promise.resolve({ id: DRAFT }) }
const pedido = (body: unknown) =>
  new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest
const RUTAS = [
  ['PATCH /draft/[id]', () => PATCH(pedido({ config_partial: { name: 'Editado' }, version: 3 }), ctx)],
  ['POST /draft/[id]/assistant', () => asistente(pedido({ message: 'ponle Editado' }), ctx)],
] as const

describe('editar un borrador mientras se publica', () => {
  beforeEach(() => {
    fila = { id: DRAFT, status: 'draft', version: 3, config: createInitialConfig() }
    publicarEntreMedio = true
  })

  it.each(RUTAS)('%s: 409 y el borrador en publicación queda igual', async (_n, llamar) => {
    const res = await llamar()
    expect(res.status).toBe(409)
    expect(fila).toMatchObject({ status: 'creating', version: 3 })
  })

  it.each(RUTAS)('%s: sin publicación de por medio, guarda', async (_n, llamar) => {
    publicarEntreMedio = false
    const res = await llamar()
    expect(res.status).toBe(200)
    expect(fila).toMatchObject({ status: 'draft', version: 4 })
  })
})
