// Tarjeta de grupo de un torneo que NO afecta estadísticas (`tournaments.afecta_estadisticas = false`): no entra al
// historial personal ni, por lo tanto, al índice. Incidente LB Open (migración 20261207200000): dos tarjetas de prueba
// entraron al historial de un jugador por el camino de ronda libre y le movieron el índice.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import {
  fetchTarjetaCuentaParaEstadisticas,
  guardarTarjetaEnHistorial,
  tengoTarjetaPorGuardar,
  type RatingsPorTee,
} from './ronda-libre-finalizar'
import { teesComoLosDevuelveLaBase } from '@/test/tees-por-prefijo'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

type Respuesta = { data?: unknown; error?: unknown }

/** Cliente falso: cada `from(tabla)` resuelve lo de `porTabla[tabla]`; el RPC del guardado queda espiado. */
function fakeSupabase(porTabla: Record<string, Respuesta>) {
  const tablas: string[] = []
  const rpc = vi.fn(async (fn: string) => (fn === 'guardar_tarjeta_ronda_libre' ? { data: 'h1', error: null } : { data: true, error: null }))
  return {
    tablas, rpc,
    from(tabla: string) {
      tablas.push(tabla)
      let patron: string | undefined
      const resolver = () => {
        const res = { data: null, error: null, ...(porTabla[tabla] ?? {}) } as Respuesta
        // La búsqueda del tee por nombre recibe una lista con nombres, como de la base (`teesComoLosDevuelveLaBase`).
        if (tabla === 'course_tees' && patron !== undefined && !res.error) res.data = teesComoLosDevuelveLaBase(res.data, patron)
        return res
      }
      const proxy: Record<string, unknown> = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') return (res: (v: unknown) => unknown) => Promise.resolve(resolver()).then(res)
          if (prop === 'ilike') return (_col: string, p: string) => { patron = p; return proxy }
          return () => proxy
        },
      })
      return proxy
    },
  }
}

const PAR: Record<number, number> = { 1: 4, 2: 4, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4, 9: 5, 10: 4, 11: 3, 12: 4, 13: 4, 14: 3, 15: 4, 16: 4, 17: 5, 18: 5 }
const scores18: Record<number, number> = {}
for (let h = 1; h <= 18; h++) scores18[h] = PAR[h] + 1
const ronda = {
  course_name: 'Los Leones', course_id: 'c1', fecha: '2026-12-10', formato_juego: 'stroke_play' as const, modo_juego: 'gross' as const,
  holes: 18, hoyo_inicio: 1, tees: 'azul', id: 'r1', codigo: 'ABC', estado: 'en_curso', ronda_libre_jugadores: [],
}
const input = () => ({
  ronda, jugador: { id: 'p1', tees: null }, userId: 'u1', scores: scores18, scoresPorJugador: {},
  hoyos: hoyosDeLaRonda(1, 18), parMap: PAR, ratingsPorTee: new Map() as RatingsPorTee,
})
const grupoDe = (afecta: boolean | null) => ({ tournament_groups: { data: [{ tournament_id: 't1', tournaments: { afecta_estadisticas: afecta } }] } })
const TEE = { course_tees: { data: { rating: 71.3, slope: 128 } } }

beforeEach(() => captureError.mockClear())

describe('fetchTarjetaCuentaParaEstadisticas', () => {
  it('ronda libre suelta (sin grupo de torneo): cuenta', async () => {
    expect(await fetchTarjetaCuentaParaEstadisticas(fakeSupabase({ tournament_groups: { data: [] } }) as never, 'r1')).toBe(true)
  })
  it('grupo de un torneo que afecta estadísticas: cuenta; que no afecta (o sin el dato): no cuenta', async () => {
    expect(await fetchTarjetaCuentaParaEstadisticas(fakeSupabase(grupoDe(true)) as never, 'r1')).toBe(true)
    expect(await fetchTarjetaCuentaParaEstadisticas(fakeSupabase(grupoDe(false)) as never, 'r1')).toBe(false)
    expect(await fetchTarjetaCuentaParaEstadisticas(fakeSupabase(grupoDe(null)) as never, 'r1')).toBe(false)
  })
  it('la lectura falla, o el grupo existe pero el torneo no se pudo leer: null (no se sabe), y se reporta', async () => {
    expect(await fetchTarjetaCuentaParaEstadisticas(fakeSupabase({ tournament_groups: { error: { message: 'red' } } }) as never, 'r1')).toBeNull()
    expect(await fetchTarjetaCuentaParaEstadisticas(fakeSupabase({ tournament_groups: { data: [{ tournament_id: 't1', tournaments: null }] } }) as never, 'r1')).toBeNull()
    expect(captureError).toHaveBeenCalledTimes(2)
  })
})

describe('guardarTarjetaEnHistorial — torneo que no afecta estadísticas', () => {
  it('no guarda la tarjeta (ni el RPC ni el INSERT): `no_cuenta`, con la tarjeta para mostrar', async () => {
    const sb = fakeSupabase({ ...grupoDe(false), ...TEE })
    const r = await guardarTarjetaEnHistorial(sb as never, input())
    expect(r.status).toBe('no_cuenta')
    expect(r.tarjeta.totalGross).toBe(90)
    expect(sb.rpc).not.toHaveBeenCalled()
    expect(sb.tablas).not.toContain('historical_rounds')
  })
  it('torneo que sí afecta estadísticas: se guarda como siempre', async () => {
    const sb = fakeSupabase({ ...grupoDe(true), ...TEE })
    const r = await guardarTarjetaEnHistorial(sb as never, input())
    expect(r.status).toBe('insertada')
    expect(sb.rpc).toHaveBeenCalledWith('guardar_tarjeta_ronda_libre', expect.anything())
  })
  it('ronda libre que no es de torneo: no cambia, se guarda', async () => {
    const sb = fakeSupabase({ tournament_groups: { data: [] }, ...TEE })
    expect((await guardarTarjetaEnHistorial(sb as never, input())).status).toBe('insertada')
  })
  it('no se pudo leer el torneo: error reintentable, nunca se guarda como si contara', async () => {
    const sb = fakeSupabase({ tournament_groups: { error: { message: 'Failed to fetch' } }, ...TEE })
    const r = await guardarTarjetaEnHistorial(sb as never, input())
    expect(r.status).toBe('error')
    expect(sb.rpc).not.toHaveBeenCalled()
  })
})

describe('tengoTarjetaPorGuardar — torneo que no afecta estadísticas', () => {
  const rondaCerrada = { id: 'r1', formato_juego: 'stroke_play', ronda_libre_jugadores: [{ id: 'p1', user_id: 'u1', scores: { 1: 5 } }] }
  it('no ofrece guardar una tarjeta que no va a contar', async () => {
    const sb = fakeSupabase({ ...grupoDe(false), historical_rounds: { data: [] }, ronda_equipos: { data: [] } })
    expect(await tengoTarjetaPorGuardar(sb as never, rondaCerrada, 'u1')).toBe(false)
  })
  it('torneo que cuenta, o lectura fallida: se ofrece (ante la duda, como siempre)', async () => {
    expect(await tengoTarjetaPorGuardar(fakeSupabase({ ...grupoDe(true), historical_rounds: { data: [] } }) as never, rondaCerrada, 'u1')).toBe(true)
    expect(await tengoTarjetaPorGuardar(fakeSupabase({ tournament_groups: { error: { message: 'red' } }, historical_rounds: { data: [] } }) as never, rondaCerrada, 'u1')).toBe(true)
  })
})
