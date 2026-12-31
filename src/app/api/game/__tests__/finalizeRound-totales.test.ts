// @vitest-environment node
// Cerrar la tarjeta recalcula sus totales de los hoyos antes de pasarla al historial (que lee `rounds.total_gross`).
// Si la relectura tras el último golpe falló, la tarjeta llegaba al cierre con los totales de un hoyo antes y el
// reenvío posterior del jugador chocaba con «ronda cerrada»: el historial quedaba con el bruto equivocado.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const recalcular = vi.hoisted(() => vi.fn(async () => ({ totalGross: 90, totalNet: 78, totalPoints: 0 })))
const historial = vi.hoisted(() => vi.fn(async () => [] as string[]))
const reintentar = vi.hoisted(() => vi.fn(async () => undefined))
const capturar = vi.hoisted(() => vi.fn())
vi.mock('@/lib/data/tournaments/totales-ronda', () => ({ recalcularTotalesDeRonda: recalcular }))
vi.mock('@/lib/data/tournaments/historial-torneo', () => ({ guardarRondaDeTorneoEnHistorial: historial }))
vi.mock('@/lib/data/tournaments/reintentar-historial', () => ({ reintentarHistorialDeLaTarjeta: reintentar }))
vi.mock('@/lib/data/tournaments/siguiente-ronda', () => ({ abrirSiguienteRonda: vi.fn(), contarTarjetasEnJuego: vi.fn(async () => 0) }))
vi.mock('../game-errors', () => ({ captureGameError: capturar }))

import { finalizeRound } from '../round-actions'

/** Cliente falso: la tarjeta está abierta, el cierre escribe sin error y las lecturas siguientes no traen nada. */
function svc() {
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'update']) b[m] = () => b
  b.single = async () => ({ data: { status: 'in_progress', round_number: 1, total_rounds: 1 }, error: null })
  b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok)
  return { from: () => b } as never
}

beforeEach(() => { recalcular.mockClear(); historial.mockClear(); reintentar.mockClear(); capturar.mockClear() })

describe('finalizeRound — totales al cerrar', () => {
  it('recalcula los totales de los hoyos antes de guardar en el historial', async () => {
    const cliente = svc()
    const res = await finalizeRound(cliente, 't1', { round_id: 'r1' })
    expect(res.status).toBe(200)
    expect(recalcular).toHaveBeenCalledWith(cliente, 'r1')
    expect(recalcular.mock.invocationCallOrder[0]).toBeLessThan(historial.mock.invocationCallOrder[0])
    expect(reintentar).not.toHaveBeenCalled()
  })

  it('si el recálculo falla, la tarjeta se cierra igual y se reporta', async () => {
    recalcular.mockRejectedValueOnce(new Error('timeout'))
    const res = await finalizeRound(svc(), 't1', { round_id: 'r1' })
    expect(res.status).toBe(200)
    expect(capturar).toHaveBeenCalledWith('finalizeRound.totales', expect.any(Error), { round_id: 'r1' })
    expect(historial).toHaveBeenCalled()
    expect(reintentar.mock.calls).toEqual([['r1']])
  })

  it('si el historial falla, la tarjeta se cierra igual, se reporta y se reintenta aparte (#1292)', async () => {
    historial.mockRejectedValueOnce(new Error('timeout'))
    const res = await finalizeRound(svc(), 't1', { round_id: 'r1' })
    expect(res.status).toBe(200)
    expect(capturar).toHaveBeenCalledWith('finalizeRound.historial', expect.any(Error), { round_id: 'r1' })
    expect(reintentar.mock.calls).toEqual([['r1']])
  })
})
