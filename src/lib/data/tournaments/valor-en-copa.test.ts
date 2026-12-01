// Valor por match de la copa: lectura con respaldo a 1 sin la migración, escritura con sus rechazos.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
beforeEach(() => captureError.mockClear())
import {
  copaValoresBloqueados, escribirValorEnCopa, esCopaBloqueada, esSinColumnasDeValorEnCopa, leerMatchesConValor, leerValoresDeLaCopa,
} from './valor-en-copa'

type Resp = { data: unknown; error: unknown }

/** Cliente falso: cada `from()` consume la siguiente respuesta y anota lo que se pidió. */
function cliente(respuestas: Resp[]) {
  const pedidos: Array<{ select?: string; update?: unknown; eq: Array<[string, unknown]> }> = []
  const from = () => {
    const pedido: (typeof pedidos)[number] = { eq: [] }
    pedidos.push(pedido)
    const resp = respuestas.shift() ?? { data: null, error: { code: 'X' } }
    const b = {
      select: (s: string) => { pedido.select = s; return b },
      update: (u: unknown) => { pedido.update = u; return b },
      eq: (c: string, v: unknown) => { pedido.eq.push([c, v]); return b },
      order: () => b,
      then: (ok: (r: Resp) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resp).then(ok, ko),
    }
    return b
  }
  return { cliente: { from } as never, pedidos }
}

describe('esSinColumnasDeValorEnCopa / esCopaBloqueada', () => {
  it('42703, PGRST204 y 42501 son «sin columnas»; otro código no', () => {
    expect(['42703', 'PGRST204', '42501'].map((code) => esSinColumnasDeValorEnCopa({ code }))).toEqual([true, true, true])
    expect(esSinColumnasDeValorEnCopa({ code: '57014' })).toBe(false)
    expect(esSinColumnasDeValorEnCopa(null)).toBe(false)
  })
  it('bloqueada solo con el P0001 del trigger (HINT copa_valores_bloqueados)', () => {
    expect(esCopaBloqueada({ code: 'P0001', hint: 'copa_valores_bloqueados' })).toBe(true)
    expect(esCopaBloqueada({ code: 'P0001', hint: 'grupos_fijos' })).toBe(false)
  })
})

describe('leerValoresDeLaCopa', () => {
  it('lee valor y marca por grupo; lo inválido vale 1', async () => {
    const { cliente: c } = cliente([{ data: [
      { id: 'g1', valor_en_copa: 2, es_capitanes: true }, { id: 'g2', valor_en_copa: 1, es_capitanes: false }, { id: 'g3', valor_en_copa: 9, es_capitanes: null },
    ], error: null }])
    const valores = await leerValoresDeLaCopa(c, 't1')
    expect(Object.fromEntries(valores)).toEqual({
      g1: { valor: 2, capitanes: true }, g2: { valor: 1, capitanes: false }, g3: { valor: 1, capitanes: false },
    })
  })
  it('sin la migración (42703) → mapa vacío: todo vale 1', async () => {
    const { cliente: c } = cliente([{ data: null, error: { code: '42703' } }])
    expect((await leerValoresDeLaCopa(c, 't1')).size).toBe(0)
  })
  it('otro error LANZA (un marcador con el valor equivocado sería incorrecto)', async () => {
    const { cliente: c } = cliente([{ data: null, error: { code: '57014' } }])
    await expect(leerValoresDeLaCopa(c, 't1')).rejects.toMatchObject({ code: '57014' })
  })
})

describe('leerMatchesConValor', () => {
  it('con la migración: los matches con nombre y valor, disponible', async () => {
    const { cliente: c } = cliente([{ data: [{ id: 'g1', name: 'Match 1', valor_en_copa: 3, es_capitanes: false }], error: null }])
    expect(await leerMatchesConValor(c, 't1')).toEqual({ matches: [{ id: 'g1', nombre: 'Match 1', valor: 3, capitanes: false }], disponible: true })
  })
  it('sin la migración: relee solo id y nombre, todo a 1, no disponible', async () => {
    const { cliente: c, pedidos } = cliente([{ data: null, error: { code: '42703' } }, { data: [{ id: 'g1', name: 'Match 1' }], error: null }])
    expect(await leerMatchesConValor(c, 't1')).toEqual({ matches: [{ id: 'g1', nombre: 'Match 1', valor: 1, capitanes: false }], disponible: false })
    expect(pedidos[1].select).toBe('id, name')
  })
})

describe('copaValoresBloqueados', () => {
  const admin = (r: Resp) => ({ rpc: async () => r }) as never
  it('true/false de la función; null si la función no existe (PGRST202)', async () => {
    expect(await copaValoresBloqueados(admin({ data: true, error: null }), 't1')).toBe(true)
    expect(await copaValoresBloqueados(admin({ data: false, error: null }), 't1')).toBe(false)
    expect(await copaValoresBloqueados(admin({ data: null, error: { code: 'PGRST202' } }), 't1')).toBeNull()
    await expect(copaValoresBloqueados(admin({ data: null, error: { code: '57014' } }), 't1')).rejects.toBeTruthy()
  })
})

describe('escribirValorEnCopa', () => {
  it('un match: UPDATE del grupo dentro del torneo', async () => {
    const { cliente: c, pedidos } = cliente([{ data: [{ id: 'g1' }], error: null }])
    expect(await escribirValorEnCopa(c, 't1', { tipo: 'match', grupoId: 'g1', valor: 2, capitanes: true })).toEqual({ ok: true })
    expect(pedidos[0].update).toEqual({ valor_en_copa: 2, es_capitanes: true })
    expect(pedidos[0].eq).toEqual([['id', 'g1'], ['tournament_id', 't1']])
  })
  it('restablecer: UN UPDATE de todo el torneo a 1 sin marca', async () => {
    const { cliente: c, pedidos } = cliente([{ data: [{ id: 'g1' }, { id: 'g2' }], error: null }])
    expect(await escribirValorEnCopa(c, 't1', { tipo: 'restablecer' })).toEqual({ ok: true })
    expect(pedidos).toHaveLength(1)
    expect(pedidos[0].update).toEqual({ valor_en_copa: 1, es_capitanes: false })
    expect(pedidos[0].eq).toEqual([['tournament_id', 't1']])
  })
  it('rechazos: sin columnas, bloqueado por el trigger, grupo ajeno o inexistente', async () => {
    const cambio = { tipo: 'match', grupoId: 'g1', valor: 2, capitanes: false } as const
    expect(await escribirValorEnCopa(cliente([{ data: null, error: { code: 'PGRST204' } }]).cliente, 't1', cambio)).toEqual({ ok: false, motivo: 'sin_columnas' })
    expect(await escribirValorEnCopa(cliente([{ data: null, error: { code: 'P0001', hint: 'copa_valores_bloqueados' } }]).cliente, 't1', cambio))
      .toEqual({ ok: false, motivo: 'bloqueado' })
    expect(await escribirValorEnCopa(cliente([{ data: [], error: null }]).cliente, 't1', cambio)).toEqual({ ok: false, motivo: 'no_encontrado' })
    await expect(escribirValorEnCopa(cliente([{ data: null, error: { code: '57014' } }]).cliente, 't1', cambio)).rejects.toBeTruthy()
  })
})

describe('42501 se tolera pero NO en silencio (Fable G v1 P2-5; una vez por proceso, G v2 P2-2)', () => {
  it('columna ausente (42703 / PGRST204): todo a 1 sin reportar', async () => {
    await leerValoresDeLaCopa(cliente([{ data: null, error: { code: '42703' } }]).cliente, 't1')
    await escribirValorEnCopa(cliente([{ data: null, error: { code: 'PGRST204' } }]).cliente, 't1', { tipo: 'restablecer' })
    expect(captureError).not.toHaveBeenCalled()
  })
  it('sin permiso (42501): todo a 1, pero se reporta con captureError UNA sola vez por proceso', async () => {
    // Módulo fresco: la marca «ya se reportó» es del proceso y otro test pudo haberla gastado.
    vi.resetModules()
    const { leerValoresDeLaCopa, leerMatchesConValor, escribirValorEnCopa } = await import('./valor-en-copa')
    expect((await leerValoresDeLaCopa(cliente([{ data: null, error: { code: '42501' } }]).cliente, 't1')).size).toBe(0)
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ code: '42501' }), expect.objectContaining({ context: 'valor-en-copa.leer-valores.sin-permiso' }))
    const { cliente: c } = cliente([{ data: null, error: { code: '42501' } }, { data: [{ id: 'g1', name: 'Match 1' }], error: null }])
    expect((await leerMatchesConValor(c, 't1')).disponible).toBe(false)
    expect(await escribirValorEnCopa(cliente([{ data: null, error: { code: '42501' } }]).cliente, 't1', { tipo: 'restablecer' }))
      .toEqual({ ok: false, motivo: 'sin_columnas' })
    // El polling relee cada pocos segundos: 4 lecturas/escrituras con 42501, un solo reporte.
    await leerValoresDeLaCopa(cliente([{ data: null, error: { code: '42501' } }]).cliente, 't1')
    expect(captureError).toHaveBeenCalledTimes(1)
  })
})
