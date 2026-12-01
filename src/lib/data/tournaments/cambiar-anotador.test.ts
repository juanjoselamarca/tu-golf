import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import { cambiarAnotadorDeGrupo } from './cambiar-anotador'

function cliente(respuesta: { data?: unknown; error?: { code: string; details?: string } | null } | 'cuelga' | 'lanza') {
  const rpc = vi.fn(() => {
    if (respuesta === 'lanza') return Promise.reject(new Error('fetch failed'))
    if (respuesta === 'cuelga') return new Promise(() => {})
    return Promise.resolve({ data: respuesta.data ?? null, error: respuesta.error ?? null })
  })
  return { rpc } as never as { rpc: typeof rpc }
}

beforeEach(() => captureError.mockClear())

describe('cambiarAnotadorDeGrupo', () => {
  it('manda el grupo, el anotador nuevo y el que el panel tenía a la vista', async () => {
    const c = cliente({ data: { estado: 'ok', anotador: 'u-org', turno: 1 } })
    expect(await cambiarAnotadorDeGrupo(c as never, 'g1', 'u-org', 'u-juan')).toEqual({ estado: 'ok', anotador: 'u-org' })
    expect(c.rpc).toHaveBeenCalledWith('cambiar_anotador_de_grupo', { p_group_id: 'g1', p_anotador: 'u-org', p_esperado: 'u-juan' })
    expect(captureError).not.toHaveBeenCalled()
  })

  it('sin anotador a la vista manda p_esperado null', async () => {
    const c = cliente({ data: { estado: 'ok', anotador: 'u-org', turno: 1 } })
    await cambiarAnotadorDeGrupo(c as never, 'g1', 'u-org', null)
    expect(c.rpc).toHaveBeenCalledWith('cambiar_anotador_de_grupo', { p_group_id: 'g1', p_anotador: 'u-org', p_esperado: null })
  })

  it("'cambio': otro cambio llegó antes, devuelve el anotador vigente sin reportar error", async () => {
    const r = await cambiarAnotadorDeGrupo(cliente({ data: { estado: 'cambio', anotador: 'u-pedro', turno: 2 } }) as never, 'g1', 'u-org', 'u-juan')
    expect(r).toEqual({ estado: 'cambio', anotador: 'u-pedro' })
    expect(captureError).not.toHaveBeenCalled()
  })

  it("'cambio' con el vigente igual al pedido (reintento tras un plazo vencido que sí entró): ok", async () => {
    const r = await cambiarAnotadorDeGrupo(cliente({ data: { estado: 'cambio', anotador: 'u-org', turno: 1 } }) as never, 'g1', 'u-org', 'u-juan')
    expect(r).toEqual({ estado: 'ok', anotador: 'u-org' })
  })

  it.each([
    [{ code: 'P0002' }, 'cerrada', 'Esta tarjeta ya se cerró.'],
    [{ code: 'P0003', details: 'ronda demo' }, 'demo', 'Es una tarjeta de demo: no cambia de anotador.'],
    [{ code: 'P0003', details: 'solo el organizador' }, 'sin_permiso', 'Solo el organizador cambia el anotador.'],
    [{ code: 'P0003', details: 'sin sesión' }, 'sin_sesion', 'Tu sesión expiró. Vuelve a entrar.'],
    [{ code: 'P0004' }, 'invalido', 'Esa persona ya no tiene cuenta. Elige otra.'],
    [{ code: 'P0001' }, 'no_existe', 'Ese grupo ya no está en el torneo.'],
    [{ code: '57014' }, 'sin_respuesta', 'Sin señal. Prueba de nuevo.'],
  ])('error %o → %s, con su copy y a captureError', async (error, motivo, mensaje) => {
    const r = await cambiarAnotadorDeGrupo(cliente({ error }) as never, 'g1', 'u-org', null)
    expect(r).toEqual({ estado: 'error', motivo, mensaje })
    expect(captureError).toHaveBeenCalledTimes(1)
  })

  it('sin red (lanza) o respuesta desconocida: sin_respuesta, nunca lanza', async () => {
    expect(await cambiarAnotadorDeGrupo(cliente('lanza') as never, 'g1', 'u-org', null)).toMatchObject({ estado: 'error', motivo: 'sin_respuesta' })
    expect(await cambiarAnotadorDeGrupo(cliente({ data: { estado: 'raro' } }) as never, 'g1', 'u-org', null)).toMatchObject({ estado: 'error', motivo: 'sin_respuesta' })
    expect(captureError).toHaveBeenCalledTimes(2)
  })

  it('la RPC no contesta en el plazo: sin_respuesta', async () => {
    vi.useFakeTimers()
    try {
      const p = cambiarAnotadorDeGrupo(cliente('cuelga') as never, 'g1', 'u-org', null)
      await vi.advanceTimersByTimeAsync(12_001)
      expect(await p).toMatchObject({ estado: 'error', motivo: 'sin_respuesta' })
    } finally {
      vi.useRealTimers()
    }
  })
})
