// @vitest-environment node
// Los totales de la tarjeta (`rounds.total_*`) salen de releer los hoyos después de cada golpe. Antes el error de esa
// lectura se ignoraba: con la base fallando la suma daba 0 y se GUARDABA 0 en la tarjeta. Si era el último hoyo, la
// tarjeta cerraba con total_gross 0 y el historial la sacaba (historial-torneo: `!(total_gross > 0)`).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import { upsertScore } from '../actions'
import { sumarTotales } from '@/lib/data/tournaments/totales-ronda'

const ROUND = '6f1c2a9e-3b4d-4e5f-8a7b-1c2d3e4f5a6b'
const HOLE_SCORE = '0b9a8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d'
const DISPOSITIVO = '3d7a1f6e-2b8c-4d9e-a0f1-5c6b7a8d9e0f'

type Res = { data: unknown; error: unknown }

function base(opciones: { lecturaHoyos?: Res; errorUpdate?: unknown; aplicado?: boolean } = {}) {
  const updates: Record<string, unknown>[] = []
  const hoyos: Res = opciones.lecturaHoyos ?? {
    data: [{ gross_score: 5, net_score: 4, points: 3 }, { gross_score: 6, net_score: null, points: 1 }],
    error: null,
  }
  function builder(single: Res, lista: Res, tabla: string) {
    const b: Record<string, unknown> = {}
    let esUpdate = false
    for (const m of ['select', 'eq', 'not', 'upsert']) b[m] = () => b
    b.update = (fila: Record<string, unknown>) => { esUpdate = true; if (tabla === 'rounds') updates.push(fila); return b }
    b.single = () => Promise.resolve(single)
    b.then = (ok: (r: Res) => unknown) =>
      Promise.resolve(esUpdate ? { data: null, error: opciones.errorUpdate ?? null } : lista).then(ok)
    return b
  }
  const svc = {
    rpc: () => Promise.resolve({ data: { aplicado: opciones.aplicado ?? true, id: HOLE_SCORE }, error: null }),
    from: (table: string) => {
      if (table === 'rounds') return builder({ data: { status: 'in_progress' }, error: null }, { data: null, error: null }, table)
      if (table === 'hole_scores') return builder({ data: { id: HOLE_SCORE }, error: null }, hoyos, table)
      if (table === 'score_audit_log') return { insert: () => Promise.resolve({ data: null, error: null }) }
      throw new Error(`tabla inesperada: ${table}`)
    },
  }
  return { svc: svc as never, updates }
}

const golpe = (extra: Record<string, unknown> = {}) => ({ round_id: ROUND, hole_number: 7, par: 4, gross_score: 5, ...extra })

beforeEach(() => { vi.clearAllMocks() })

describe('upsertScore · totales de la tarjeta', () => {
  it('suma los hoyos guardados y los escribe en la tarjeta (neto sin derivar suma el bruto)', async () => {
    const { svc, updates } = base()
    const res = await upsertScore(svc, null, golpe())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, totalGross: 11, totalNet: 10, totalPoints: 4 })
    expect(updates).toEqual([{ total_gross: 11, total_net: 10, total_points: 4 }])
  })

  it('si la relectura de los hoyos falla, NO escribe 0 en la tarjeta: 503 para que el scorer reenvíe', async () => {
    const { svc, updates } = base({ lecturaHoyos: { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } } })
    const res = await upsertScore(svc, null, golpe())
    expect(res.status).toBe(503)
    expect(updates).toEqual([])
    expect(captureError).toHaveBeenCalledWith(
      expect.objectContaining({ code: '57014' }),
      expect.objectContaining({ context: 'game-engine.upsert_score.totales' }),
    )
  })

  it('si el UPDATE de los totales falla, no responde éxito con unos totales que no quedaron', async () => {
    const { svc } = base({ errorUpdate: { code: '40P01', message: 'deadlock detected' } })
    const res = await upsertScore(svc, null, golpe())
    expect(res.status).toBe(503)
    expect(await res.json()).not.toHaveProperty('totalGross')
  })

  it('el reenvío descartado (mismo seq tras el 503) recalcula los totales y los deja bien', async () => {
    const { svc, updates } = base({ aplicado: false })
    const res = await upsertScore(svc, null, golpe({ seq: 3, dispositivo: DISPOSITIVO }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, descartado: true })
    expect(updates).toEqual([{ total_gross: 11, total_net: 10, total_points: 4 }])
  })

  it('el reenvío descartado con la relectura todavía fallando: 503 otra vez, sin «descartado» ni escribir', async () => {
    const { svc, updates } = base({ aplicado: false, lecturaHoyos: { data: null, error: { code: '57014', message: 'timeout' } } })
    const res = await upsertScore(svc, null, golpe({ seq: 3, dispositivo: DISPOSITIVO }))
    expect(res.status).toBe(503)
    expect(await res.json()).not.toHaveProperty('descartado')
    expect(updates).toEqual([])
  })

  it('sumarTotales: sin hoyos con golpe, todo en 0 (borrar el último golpe deja la tarjeta en 0)', () => {
    expect(sumarTotales([])).toEqual({ totalGross: 0, totalNet: 0, totalPoints: 0 })
  })
})
