/**
 * El cierre de una tarjeta individual (/score) de un cruce de llave, por el hook (Fable v1 P2-2): «no se sabe si es un
 * cruce» relee y, si sigue sin saberse, no cierra (P1-1); el último hoyo en pantalla se confirma con su par antes de
 * decidir si el match terminó (P1-2); hoyo saltado frena, match dejado cierra sin terminar (P1-3). La regla vive en
 * `src/golf/ronda-libre/cierre-del-cruce.ts`; aquí se prueba que el cierre real la usa.
 */
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useFinalizeRonda } from '@/app/ronda-libre/[codigo]/score/hooks/useFinalizeRonda'
import { finalizarRondaLibre } from '@/lib/data/ronda-libre-scores'
import { fetchRondaParaCierre } from '@/lib/data/ronda-libre-finalizar'
import { addToast } from '@/hooks/useToast'
import { AVISO_FINALIZAR_SIN_SERVIDOR, avisoFaltaElHoyo } from '@/components/ronda/finalizar-copy'

const chain = (resolved: unknown): unknown => new Proxy({}, {
  get: (_t, prop) => prop === 'then' ? (r: (v: unknown) => void) => r(resolved) : () => chain(resolved),
})
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    from: () => ({ update: () => chain({ error: null }), insert: () => chain({ data: { id: 'h1' }, error: null }), delete: () => chain({ error: null }), select: () => chain({ data: null, count: 0, error: null }) }),
    rpc: async () => ({ data: 'h1', error: null }),
  }),
}))
vi.mock('@/lib/ronda/score-storage', async (orig) => ({ ...(await orig<typeof import('@/lib/ronda/score-storage')>()), clearScores: vi.fn(), saveScores: vi.fn() }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/push-notifications', () => ({ getNotifPrefs: vi.fn(() => ({ partidas_terminadas: false })) }))
vi.mock('@/lib/round-notifications', () => ({ triggerRoundUpdatePush: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ addToast: vi.fn() }))
vi.mock('@/lib/data/ronda-libre-finalizar', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/ronda-libre-finalizar')>()),
  fetchRondaParaCierre: vi.fn(),
}))
vi.mock('@/lib/data/ronda-libre-scores', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/ronda-libre-scores')>()),
  finalizarRondaLibre: vi.fn(async () => ({ finalizada: true, error: null })),
}))
vi.mock('@/lib/ronda/helpers', async (orig) => ({ ...(await orig<typeof import('@/lib/ronda/helpers')>()), haptic: vi.fn() }))
globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true } as Response)) as unknown as typeof fetch

const HOYOS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const PAR = Object.fromEntries(HOYOS.map(h => [h, 4]))
const hasta = (n: number, golpes = 4) => Object.fromEntries(HOYOS.filter(h => h <= n).map(h => [h, golpes]))

function montar(o: { p1: Record<number, number>; p2: Record<number, number>; hoyoEnPantalla: number; esCruce: boolean | null; releer?: boolean | null }) {
  // La base: lo que el guardado sube es lo que la lectura del cierre ve después.
  const base: Record<string, Record<number, number>> = { p1: { ...o.p1 }, p2: { ...o.p2 } }
  vi.mocked(fetchRondaParaCierre).mockImplementation(async () => ({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { ...base.p1 } }, { id: 'p2', scores: { ...base.p2 } }] }) as never)
  const guardarAhora = vi.fn(async (id: string, s: Record<number, number>) => { base[id] = { ...s }; return 'guardado' as const })
  const irAlHoyo = vi.fn()
  const releerCruceDeLlave = vi.fn(async () => (o.releer === undefined ? o.esCruce : o.releer))
  const { result } = renderHook(() => useFinalizeRonda({
    playerHcp: {},
    ronda: {
      id: 'r1', codigo: 'ABC123', course_name: 'Los Leones', course_id: 'c1', holes: 9, estado: 'en_curso', tees: 'azul',
      fecha: '2026-12-24', formato_juego: 'match_play', modo_juego: 'gross', hoyo_inicio: 1, admin_mode: false, recorridos: null,
      ronda_libre_jugadores: [
        { id: 'p1', nombre: 'Ana', user_id: 'u1', scores: o.p1, handicap: 10, tees: 'azul' },
        { id: 'p2', nombre: 'Beto', user_id: 'u2', scores: o.p2, handicap: 10, tees: 'azul' },
      ],
    } as never,
    activeJugadorId: 'p1',
    scores: { p1: o.p1, p2: o.p2 },
    parMap: PAR,
    holeDataMap: Object.fromEntries(HOYOS.map(h => [h, { numero: h, par: 4, stroke_index: h }])) as never,
    codigo: 'ABC123',
    authUserId: 'u1',
    esCruceDeLlave: () => o.esCruce,
    releerCruceDeLlave,
    hoyoEnPantalla: o.hoyoEnPantalla,
    irAlHoyo,
    guardarAhora,
    marcarFinalizando: vi.fn(),
    setScores: vi.fn(),
    setSaveStatus: vi.fn(),
    setHasUnsaved: vi.fn(),
    setHistoricalRoundId: vi.fn(),
  } as never))
  const finalizar = async () => {
    await act(async () => { await result.current.finalizeRound() })
    await act(async () => { await result.current.finalizeRound() })
  }
  return { result, finalizar, guardarAhora, irAlHoyo, releerCruceDeLlave }
}

beforeEach(() => { vi.clearAllMocks() })

describe('useFinalizeRonda — cruce de llave', () => {
  it('no se sabe si es cruce y la relectura tampoco lo sabe: no guarda, no rellena, no cierra; avisa', async () => {
    const t = montar({ p1: hasta(5), p2: hasta(5), hoyoEnPantalla: 6, esCruce: null, releer: null })
    await t.finalizar()
    expect(t.releerCruceDeLlave).toHaveBeenCalledTimes(1)
    expect(t.guardarAhora).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_SIN_SERVIDOR.title, type: 'error' }))
  })

  it('no se sabe, la relectura dice que SÍ y el match quedó en el 5: cierra su tarjeta sin rellenar con par; la ronda la decide el comité', async () => {
    const t = montar({ p1: hasta(5), p2: hasta(5), hoyoEnPantalla: 6, esCruce: null, releer: true })
    await t.finalizar()
    expect(t.guardarAhora).toHaveBeenCalledWith('p1', hasta(5))
    expect(t.result.current.roundDone).toBe(true)
    // Las tarjetas no están completas: el scorer individual no cierra la ronda (tampoco el cierre forzado: 045f817d7).
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('match decidido: no relee (no hay nada que decidir) y cierra como siempre', async () => {
    // p1 gana los 5 primeros: 5&4 tras el 5.
    const t = montar({ p1: hasta(5, 3), p2: hasta(5), hoyoEnPantalla: 5, esCruce: null })
    await t.finalizar()
    expect(t.releerCruceDeLlave).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).toHaveBeenCalled()
  })

  it('el mismo match sin terminar fuera de una llave: se rellena con par como siempre', async () => {
    const t = montar({ p1: hasta(5), p2: hasta(5), hoyoEnPantalla: 6, esCruce: false })
    await t.finalizar()
    expect(t.guardarAhora).toHaveBeenCalledWith('p1', hasta(9))
  })

  it('hoyo saltado (falta el 4 y hay golpes después): frena, lleva al 4 y no guarda', async () => {
    const p1 = hasta(5); delete p1[4]
    const t = montar({ p1, p2: hasta(5), hoyoEnPantalla: 6, esCruce: true })
    await t.finalizar()
    expect(t.irAlHoyo).toHaveBeenCalledWith(4)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: avisoFaltaElHoyo(4), type: 'error' }))
    expect(t.guardarAhora).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('último hoyo en pantalla con todo lo anterior al día: su par gris cuenta y el match (1UP) termina; se guarda con el 9', async () => {
    // p1 gana el 1 y empata el resto: 1UP tras el 8; el 9 en pantalla sin tocar (par gris) contra el 4 de p2.
    const p2 = { ...hasta(9), 1: 5 }
    const t = montar({ p1: hasta(8), p2, hoyoEnPantalla: 9, esCruce: true })
    await t.finalizar()
    expect(t.irAlHoyo).not.toHaveBeenCalled()
    expect(t.guardarAhora).toHaveBeenCalledWith('p1', hasta(9))
    expect(finalizarRondaLibre).toHaveBeenCalled()
  })
})
