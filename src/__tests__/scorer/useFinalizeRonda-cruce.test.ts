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
import { saveScores as lsSave } from '@/lib/ronda/score-storage'
import { AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR, AVISO_FINALIZAR_SIN_SERVIDOR, avisoFaltaElHoyo, avisoFaltaElHoyoDelRival } from '@/components/ronda/finalizar-copy'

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

function montar(o: { p1: Record<number, number>; p2: Record<number, number>; hoyoEnPantalla: number; esCruce: boolean | null; releer?: boolean | null; cruceSinTerminarEnPantalla?: boolean; activo?: 'p1' | 'p2'; base?: Record<string, Record<number, number>> }) {
  // La base: lo que el guardado sube es lo que la lectura del cierre ve después (compartida entre dos celulares si se pasa).
  const base: Record<string, Record<number, number>> = o.base ?? { p1: { ...o.p1 }, p2: { ...o.p2 } }
  vi.mocked(fetchRondaParaCierre).mockImplementation(async () => ({ estado: 'en_curso', jugadores: [{ id: 'p1', scores: { ...base.p1 } }, { id: 'p2', scores: { ...base.p2 } }] }) as never)
  const guardarAhora = vi.fn(async (id: string, s: Record<number, number>) => { base[id] = { ...s }; return 'guardado' as const })
  const irAlHoyo = vi.fn()
  const setScores = vi.fn()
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
    activeJugadorId: o.activo ?? 'p1',
    scores: { p1: o.p1, p2: o.p2 },
    parMap: PAR,
    holeDataMap: Object.fromEntries(HOYOS.map(h => [h, { numero: h, par: 4, stroke_index: h }])) as never,
    codigo: 'ABC123',
    authUserId: o.activo === 'p2' ? 'u2' : 'u1',
    esCruceDeLlave: () => o.esCruce,
    releerCruceDeLlave,
    cruceSinTerminar: () => o.cruceSinTerminarEnPantalla === true,
    hoyoEnPantalla: o.hoyoEnPantalla,
    irAlHoyo,
    guardarAhora,
    marcarFinalizando: vi.fn(),
    setScores,
    setSaveStatus: vi.fn(),
    setHasUnsaved: vi.fn(),
    setHistoricalRoundId: vi.fn(),
  } as never))
  const tocar = async () => { await act(async () => { await result.current.finalizeRound() }) }
  const finalizar = async () => { await tocar(); await tocar() }
  return { o, result, tocar, finalizar, guardarAhora, irAlHoyo, releerCruceDeLlave, setScores }
}

beforeEach(() => { vi.clearAllMocks(); localStorage.clear() })

describe('useFinalizeRonda — cruce de llave', () => {
  it('no se sabe si es cruce y la relectura tampoco lo sabe: no guarda, no rellena, no cierra; avisa', async () => {
    const t = montar({ p1: hasta(5), p2: hasta(5), hoyoEnPantalla: 6, esCruce: null, releer: null })
    await t.finalizar()
    expect(t.releerCruceDeLlave).toHaveBeenCalledTimes(1)
    expect(t.guardarAhora).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_SIN_SERVIDOR.title, type: 'error' }))
  })

  it('no se sabe, la relectura dice que SÍ y el match quedó en el 5: no guarda ni cierra nada; lo cierra el organizador (Fable v2 P1-A)', async () => {
    const t = montar({ p1: hasta(5), p2: hasta(5), hoyoEnPantalla: 6, esCruce: null, releer: true })
    await t.finalizar()
    expect(t.guardarAhora).not.toHaveBeenCalled()
    expect(t.result.current.roundDone).toBe(false)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR.title }))
  })

  it('match dejado en /score: sin hoja que prometa nada, no guarda, no cierra la tarjeta ni la ronda; avisa quién lo cierra (Fable v2 P1-A)', async () => {
    const t = montar({ p1: hasta(5), p2: hasta(5), hoyoEnPantalla: 6, esCruce: true, cruceSinTerminarEnPantalla: true })
    await t.tocar()
    expect(t.result.current.confirmFinalize).toBe(false)
    expect(t.guardarAhora).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(t.result.current.roundDone).toBe(false)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ ...AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR, type: 'info' }))
    // Por la hoja (si alguien llegara a confirmar) tampoco: el cierre comprueba con las tarjetas frescas.
    vi.mocked(addToast).mockClear()
    const conHoja = montar({ p1: hasta(5), p2: hasta(5), hoyoEnPantalla: 6, esCruce: true })
    await conHoja.finalizar()
    expect(conHoja.guardarAhora).not.toHaveBeenCalled()
    expect(conHoja.result.current.roundDone).toBe(false)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR.title }))
  })

  it('la hoja se abrió sin saber si era cruce y la relectura dice que SÍ: no cierra con la hoja vieja, la vuelve a mostrar (Fable v2 P1-B)', async () => {
    // 1UP tras el 8 y el 9 en pantalla (par gris contra el 4 de Beto): como cruce el match termina, pero la hoja que se vio era la de «no se sabe».
    const p2 = { ...hasta(9), 1: 5 }
    const t = montar({ p1: hasta(8), p2, hoyoEnPantalla: 9, esCruce: null, releer: true })
    // La pantalla aún no sabe: el match en pantalla no está decidido y se relee.
    await t.finalizar()
    expect(t.releerCruceDeLlave).toHaveBeenCalledTimes(1)
    expect(t.guardarAhora).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(t.result.current.confirmFinalize).toBe(true)
    // Con la hoja correcta a la vista (la lectura ya dice cruce), confirmar cierra.
    t.o.esCruce = true
    await t.tocar()
    expect(t.guardarAhora).toHaveBeenCalledWith('p1', hasta(9))
  })

  it('se tocó sin hoja (la pantalla decía «sin terminar») y las tarjetas frescas lo terminan: muestra la hoja, no cierra (Fable v2 P1-B)', async () => {
    const p2 = { ...hasta(9), 1: 5 }
    const t = montar({ p1: hasta(8), p2, hoyoEnPantalla: 9, esCruce: true, cruceSinTerminarEnPantalla: true })
    await t.tocar()
    expect(t.guardarAhora).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(t.result.current.confirmFinalize).toBe(true)
    // La hoja se arma con las tarjetas frescas del rival, no con la copia local atrasada (Fable v3 P2-2).
    const actualizar = t.setScores.mock.calls.map(([f]) => (f as (p: unknown) => Record<string, unknown>)({ p1: hasta(8), p2: hasta(8) }))
    expect(actualizar).toContainEqual({ p1: hasta(8), p2 })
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

  // Fable v3 P1: los dos con el par gris en el último hoyo. El primero que toca guarda su hoyo (no cierra, no dice «lo
  // cierra el organizador»); el segundo cierra. Sin el arreglo, el primero no subía su 9 y el segundo se trababa.
  it.each([
    ['AS tras el 8', hasta(8)],
    ['1UP de Beto tras el 8', { ...hasta(8), 1: 3 }],
  ])('último hoyo con par gris en los dos (%s): toca Ana y guarda su 9; toca Beto y cierra', async (_caso, p2) => {
    const base = { p1: hasta(8), p2: { ...p2 } }
    const ana = montar({ p1: hasta(8), p2, hoyoEnPantalla: 9, esCruce: true, cruceSinTerminarEnPantalla: true, base })
    await ana.tocar()
    expect(ana.guardarAhora).toHaveBeenCalledWith('p1', hasta(9))
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(ana.result.current.roundDone).toBe(false)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ ...avisoFaltaElHoyoDelRival(9, ['Beto']), type: 'info' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR.title }))
    expect(avisoFaltaElHoyoDelRival(9, ['Beto'])).toEqual({ title: 'Falta el hoyo 9 de Beto', message: 'Tu tarjeta quedó guardada.' })
    // El celular de Beto: el 9 de Ana ya llegó por realtime y a él le falta el suyo (par gris).
    vi.mocked(addToast).mockClear()
    const beto = montar({ p1: base.p1, p2: base.p2, hoyoEnPantalla: 9, esCruce: true, activo: 'p2', base })
    await beto.finalizar()
    expect(beto.guardarAhora).toHaveBeenCalledWith('p2', { ...p2, 9: 4 })
    expect(finalizarRondaLibre).toHaveBeenCalled()
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR.title }))
  })

  // Fable v4 P2: seguimiento del cierre del último hoyo de un cruce.
  const aplicar = (setScores: ReturnType<typeof vi.fn>, previo: Record<string, Record<number, number>>) =>
    setScores.mock.calls.map(([f]) => (f as (p: unknown) => Record<string, Record<number, number>>)(previo))

  it('último hoyo: el guardado responde «finalizada» y el par gris guardado como «Siguiente» se deshace (P2-a)', async () => {
    const t = montar({ p1: hasta(8), p2: hasta(8), hoyoEnPantalla: 9, esCruce: true, cruceSinTerminarEnPantalla: true })
    t.guardarAhora.mockResolvedValue('finalizada' as never)
    await t.tocar()
    expect(t.guardarAhora).toHaveBeenCalledWith('p1', hasta(9))
    expect(vi.mocked(lsSave).mock.calls.at(-1)).toEqual(['ABC123', 'p1', hasta(8)])
    expect(aplicar(t.setScores, { p1: hasta(9), p2: hasta(8) }).at(-1)).toEqual({ p1: hasta(8), p2: hasta(8) })
  })

  it('los dos tocan a la vez: el 9 del rival llega mientras se guarda el propio; relee y sigue a la hoja, sin «Falta el hoyo» (P2-b)', async () => {
    const base = { p1: hasta(8), p2: hasta(8) }
    const t = montar({ p1: hasta(8), p2: hasta(8), hoyoEnPantalla: 9, esCruce: true, cruceSinTerminarEnPantalla: true, base })
    t.guardarAhora.mockImplementation(async (id: string, sc: Record<number, number>) => { base[id as 'p1'] = { ...sc }; base.p2 = hasta(9); return 'guardado' as const })
    await t.tocar()
    expect(t.guardarAhora).toHaveBeenCalledWith('p1', hasta(9))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: avisoFaltaElHoyoDelRival(9, ['Beto']).title }))
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(t.result.current.confirmFinalize).toBe(true)
    expect(aplicar(t.setScores, { p1: hasta(9), p2: hasta(8) })).toContainEqual({ p1: hasta(9), p2: hasta(9) })
  })

  it('las tarjetas frescas no pisan la de un jugador con respaldo sin subir en este teléfono (P2-c)', async () => {
    const p2 = { ...hasta(9), 1: 5 }
    const local = { ...hasta(9), 1: 6 }
    localStorage.setItem('golfers_score_ABC123_p2', JSON.stringify({ codigoRonda: 'ABC123', scores: local, timestamp: Date.now(), sincronizado: false }))
    const t = montar({ p1: hasta(8), p2, hoyoEnPantalla: 9, esCruce: true, cruceSinTerminarEnPantalla: true })
    await t.tocar()
    expect(t.result.current.confirmFinalize).toBe(true)
    expect(aplicar(t.setScores, { p1: hasta(8), p2: local })).toContainEqual({ p1: hasta(8), p2: local })
  })

  it('Finalizar desde el 5 con todo al día hasta el 8: lleva al último hoyo, no dice «lo cierra el organizador» (P2-d)', async () => {
    const t = montar({ p1: hasta(8), p2: hasta(8), hoyoEnPantalla: 5, esCruce: true, cruceSinTerminarEnPantalla: true })
    await t.tocar()
    expect(t.irAlHoyo).toHaveBeenCalledWith(9)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: avisoFaltaElHoyo(9), type: 'error' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR.title }))
    expect(t.guardarAhora).not.toHaveBeenCalled()
  })
  // Fable seguimiento v1 P2: Ana ya anotó su 9, vuelve al 5 y toca Finalizar; al que le falta el 9 es a Beto. Antes:
  // «Falta el hoyo 9» y la llevaba al 9, donde no tiene nada que anotar.
  it('Finalizar desde el 5 con el 9 propio ya anotado y sin el del rival: guarda su tarjeta y avisa que falta el de Beto', async () => {
    const t = montar({ p1: hasta(9), p2: hasta(8), hoyoEnPantalla: 5, esCruce: true, cruceSinTerminarEnPantalla: true })
    await t.tocar()
    expect(t.irAlHoyo).not.toHaveBeenCalled()
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: avisoFaltaElHoyo(9) }))
    expect(t.guardarAhora).toHaveBeenCalledWith('p1', hasta(9))
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ ...avisoFaltaElHoyoDelRival(9, ['Beto']), type: 'info' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR.title }))
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(t.setScores).not.toHaveBeenCalled()
  })
})
