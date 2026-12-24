import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
import { useFinalizeGrupo } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useFinalizeGrupo'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { claveDelRespaldo, contarHoyosPendientes, leerRespaldoPendiente } from '@/lib/ronda/respaldo-local'
import { PLAZO_GUARDADO_MS } from '@/lib/red/plazos'
import type { ResultadoEnvio } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useGrupoScoreSave'
import { AVISO_FINALIZAR_SIN_SERVIDOR } from '@/components/ronda/finalizar-copy'

const respaldoSinSubir = () => localStorage.setItem(claveDelRespaldo('ABC', 'p1'), JSON.stringify({ scores: { 18: 4 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC', jugadorId: 'p1' }))

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }))
// Quien anota es u1 (Ana). El historial sólo se guarda para su propia tarjeta.
const cliente = { auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } }
vi.mock('@/lib/supabase', () => ({ createClient: () => cliente }))
const addToast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => addToast(...a) }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
vi.mock('@/lib/ronda/helpers', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ronda/helpers')>()), haptic: vi.fn() }))
const pendientes = { hay: false }
const limpiarCopiaLocalDeRonda = vi.fn()
const cerrarCopiaLocalAlFinalizar = vi.fn()
// Las dos limpiezas son las reales (sobre el localStorage de jsdom), espiadas.
vi.mock('@/lib/ronda/drives-pendientes', () => ({ PLAZO_DRIVES_AL_FINALIZAR_MS: 6_000, hayDrivesPendientes: () => false, reenviarDrivesPendientes: vi.fn() }))
vi.mock('@/lib/ronda/score-storage', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ronda/score-storage')>()
  return {
    loadGroupScores: () => ({}),
    hayPendientes: () => pendientes.hay,
    limpiarCopiaLocalDeRonda: (c: string) => { limpiarCopiaLocalDeRonda(c); real.limpiarCopiaLocalDeRonda(c) },
    cerrarCopiaLocalAlFinalizar: (c: string) => { cerrarCopiaLocalAlFinalizar(c); real.cerrarCopiaLocalAlFinalizar(c) },
  }
})

const finalizarRondaLibre = vi.fn(async () => ({ finalizada: true, error: null as unknown }))
vi.mock('@/lib/data/ronda-libre-scores', () => ({
  finalizarRondaLibre: (...a: unknown[]) => finalizarRondaLibre(...(a as [])),
  ERRCODE_SIN_RESPUESTA: 'SIN_RESPUESTA',
}))
const descartarRondaLibre = vi.fn(async () => ({ error: null as string | null, noExiste: false, cerrada: false }))
vi.mock('@/lib/data/ronda-libre-cierre', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/ronda-libre-cierre')>()),
  descartarRondaLibre: (...a: unknown[]) => descartarRondaLibre(...(a as [])),
}))

const confirmarRondaBorrada = vi.fn(async (..._a: unknown[]) => 'ronda_borrada' as string)
vi.mock('@/lib/data/ronda-libre-estado', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/ronda-libre-estado')>()),
  confirmarRondaBorrada: (...a: unknown[]) => confirmarRondaBorrada(...a),
}))
const fetchEstadoRondaLibre = vi.fn(async () => 'en_curso' as string | null)
const guardarTarjetaEnHistorial = vi.fn(async () => ({ status: 'insertada', id: null, tarjeta: {} }) as { status: string; id?: string | null; error?: unknown; tarjeta: unknown })
const recalcularIndiceGolfers = vi.fn(async () => true)
const actualizarNivelDelJugador = vi.fn(async () => {})
const avisarAlCoachRondaNueva = vi.fn()
vi.mock('@/lib/data/ronda-libre-finalizar', async () => ({
  RONDA_NO_EXISTE: 'no_existe',
  esTarjetaDeRondaDescartada: (await vi.importActual<typeof import('@/lib/data/ronda-libre-finalizar')>('@/lib/data/ronda-libre-finalizar')).esTarjetaDeRondaDescartada,
  esRondaCerrada: (await import('@/lib/data/ronda-libre-estado')).esRondaCerrada,
  fetchEstadoRondaLibre: (...a: unknown[]) => fetchEstadoRondaLibre(...(a as [])),
  guardarTarjetaEnHistorial: (...a: unknown[]) => guardarTarjetaEnHistorial(...(a as [])),
  recalcularIndiceGolfers: (...a: unknown[]) => recalcularIndiceGolfers(...(a as [])),
  actualizarNivelDelJugador: (...a: unknown[]) => actualizarNivelDelJugador(...(a as [])),
  avisarAlCoachRondaNueva: (...a: unknown[]) => avisarAlCoachRondaNueva(...a),
}))

const PAR: Record<number, number> = { 10: 4, 11: 3, 12: 4, 13: 4, 14: 3, 15: 4, 16: 4, 17: 5, 18: 5 }
const back9 = hoyosDeLaRonda(10, 9)
const rondaBase = {
  id: 'r1', codigo: 'ABC', course_name: 'X', course_id: 'c1', tees: 'azul', holes: 9, fecha: '2026-09-30', estado: 'en_curso',
  modo_juego: 'gross', formato_juego: 'stroke_play', hoyo_inicio: 10,
  ronda_libre_jugadores: [
    { id: 'p1', nombre: 'Ana', user_id: 'u1', scores: {} },
    { id: 'p2', nombre: 'Beto', user_id: null, scores: {} },
  ],
}

const enviarPendientes = vi.fn(async (_override?: Record<string, Record<number, number>>, _op?: { reintentarRechazados?: boolean }): Promise<ResultadoEnvio> => ({ estado: 'ronda_abierta', rechazadas: [] }))
type EquipoT = { id: string; scores: Record<string, number> }
// Doble del de useTeamScoreSave: hoyos de la ronda sin score del equipo → par (mismo objeto si no falta nada).
const completarEquiposConPar = vi.fn((eqs: EquipoT[], hoyos: readonly number[]) => eqs.map(e => {
  const faltan = hoyos.filter(h => e.scores[String(h)] == null)
  return faltan.length === 0 ? e : { ...e, scores: { ...e.scores, ...Object.fromEntries(faltan.map(h => [String(h), PAR[h]])) } }
}))
function montar(opts: { ronda?: typeof rondaBase; scores?: Record<string, Record<number, number>>; teamEquipos?: unknown[]; authUserId?: string | null; timba?: { retiros: Record<string, number>; enviarMarcas: () => Promise<boolean>; hoyoEnPantalla: number }; fuera?: Record<string, Record<number, true>>; enviarMarcas?: () => Promise<boolean>; handicap?: { pedirSiFalta: (e: unknown[]) => boolean }; recargar?: () => Promise<void>; anotadorDeLaTarjeta?: { turnoPintado: number | null; alCambiarElAnotador: () => void }; torneo?: unknown; cruce?: unknown } = {}) {
  const r = opts.ronda ?? rondaBase
  return renderHook(() => {
    const [scores, setScores] = useState(opts.scores ?? { p1: { 10: 4, 11: 3, 12: 4, 13: 4, 14: 3, 15: 4, 16: 4, 17: 5 }, p2: { 10: 5 } })
    const fin = useFinalizeGrupo({
      ronda: r as never, codigo: 'ABC', hoyos: back9, scores, setScores, parMap: PAR,
      teamEquipos: (opts.teamEquipos ?? []) as never, completarEquiposConPar: completarEquiposConPar as never, matchResult: null,
      authUserId: opts.authUserId === undefined ? 'u1' : opts.authUserId, enviarPendientes, timba: opts.timba, fuera: opts.fuera, enviarMarcas: opts.enviarMarcas,
      handicap: opts.handicap as never, recargar: opts.recargar, anotadorDeLaTarjeta: opts.anotadorDeLaTarjeta, torneo: opts.torneo as never, cruce: opts.cruce as never,
    })
    return { scores, fin }
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  fetchEstadoRondaLibre.mockResolvedValue('en_curso')
  finalizarRondaLibre.mockResolvedValue({ finalizada: true, error: null })
  pendientes.hay = false
  guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: null, tarjeta: {} })
})

describe('useFinalizeGrupo', () => {
  describe('tarjeta de un match de copa (LB-I): termina en su match en la copa', () => {
    const COPA = { slug: 'lb-open', nombre: 'LB Open', grupo: 'Match 3', grupoId: 'g-3', formato: 'match_play' }
    it('cerrada por este Finalizar: al match en la copa, no al resultado de la ronda', async () => {
      const { result } = montar({ torneo: COPA })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(finalizarRondaLibre).toHaveBeenCalled()
      expect(push).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC')
      expect(push).not.toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    })
    it('ya cerrada por el rival (match terminado antes, 4&3): también al match en la copa', async () => {
      fetchEstadoRondaLibre.mockResolvedValue('finalizada')
      const { result } = montar({ torneo: COPA })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(push).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC')
    })
    it('sin servidor: no navega a ningún lado (los golpes quedan en el teléfono y se reintenta)', async () => {
      pendientes.hay = true
      const { result } = montar({ torneo: COPA })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(push).not.toHaveBeenCalled()
    })
    it('torneo de otro formato (Padre-Hijo, stroke play): al en vivo del torneo, que sigue; no al resultado de su sola tarjeta', async () => {
      for (const formato of ['scramble', 'stroke_play']) {
        push.mockClear()
        const { result } = montar({ torneo: { ...COPA, formato } })
        await act(async () => { await result.current.fin.finalizeRound() })
        await act(async () => { await result.current.fin.finalizeRound() })
        expect(push).toHaveBeenCalledWith('/torneo/lb-open/en-vivo?tarjeta=ABC')
        expect(push).not.toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
      }
    })
    it('torneo que no se sabe (undefined) o ronda libre suelta (null): el resultado de la ronda, como siempre', async () => {
      for (const torneo of [undefined, null]) {
        push.mockClear()
        const { result } = montar({ torneo })
        await act(async () => { await result.current.fin.finalizeRound() })
        await act(async () => { await result.current.fin.finalizeRound() })
        expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
      }
    })
  })

  it('primer tap arma la confirmación sin finalizar', async () => {
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.fin.confirmFinalize).toBe(true)
    expect(result.current.fin.finalizing).toBe(false)
    expect(fetchEstadoRondaLibre).not.toHaveBeenCalled()
  })

  it('la confirmación no se desarma sola: queda abierta hasta que se decide (la ronda R4794T quedó sin cerrar)', async () => {
    vi.useFakeTimers()
    try {
      const { result } = montar()
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { vi.advanceTimersByTime(600_000) })
      expect(result.current.fin.confirmFinalize).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('cancelar cierra la confirmación sin finalizar', async () => {
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { result.current.fin.setConfirmFinalize(false) })
    expect(result.current.fin.confirmFinalize).toBe(false)
    expect(fetchEstadoRondaLibre).not.toHaveBeenCalled()
  })

  it('al confirmar se cierra la hoja: sin servidor no reaparece sola y Finalizar vuelve a preguntar', async () => {
    fetchEstadoRondaLibre.mockRejectedValueOnce(new Error('sin red'))
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.fin.confirmFinalize).toBe(false)
    expect(result.current.fin.finalizing).toBe(false)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.fin.confirmFinalize).toBe(true)
  })

  it('cruce de llave sin terminar: no rellena con par a nadie (lo decide el comité) y cierra igual', async () => {
    const ronda = { ...rondaBase, formato_juego: 'match_play' }
    const { result } = montar({ ronda, torneo: { slug: 'copa', nombre: 'Copa', grupo: 'Cuartos', grupoId: 'g-1', formato: 'match_play', esCruceDeLlave: true } })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.scores.p1[18]).toBeUndefined()
    expect(result.current.scores.p2[11]).toBeUndefined()
    expect(finalizarRondaLibre).toHaveBeenCalledWith(cliente, 'ABC', { jugadorId: 'p1' })
  })

  describe('cruce de llave: no se sabe si lo es (Fable v1 P1-1) y último hoyo confirmado (P1-2)', () => {
    const CRUCE = { slug: 'copa', nombre: 'Copa', grupo: 'Cuartos', grupoId: 'g-1', formato: 'match_play' }
    const ronda = { ...rondaBase, formato_juego: 'match_play' }
    it.each([
      ['el torneo no se pudo leer (undefined)', undefined],
      ['copia local de antes del campo (tarjeta de match play de torneo sin esCruceDeLlave)', CRUCE],
    ])('%s: no rellena con par, no envía, no cierra, avisa y relee', async (_caso, torneo) => {
      const recargar = vi.fn(async () => {})
      const { result } = montar({ ronda, torneo, recargar })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(result.current.scores.p1[18]).toBeUndefined()
      expect(enviarPendientes).not.toHaveBeenCalled()
      expect(finalizarRondaLibre).not.toHaveBeenCalled()
      expect(recargar).toHaveBeenCalled()
      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ ...AVISO_FINALIZAR_SIN_SERVIDOR, type: 'error' }))
    })
    it('no se sabe y la ronda YA la cerró otro: guarda el historial propio sin inventar hoyos y no vuelve a cerrar (Faltó ver 5)', async () => {
      fetchEstadoRondaLibre.mockResolvedValue('finalizada')
      const recargar = vi.fn(async () => {})
      const { result } = montar({ ronda, torneo: CRUCE, recargar })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(guardarTarjetaEnHistorial).toHaveBeenCalled()
      expect(result.current.scores.p1[18]).toBeUndefined()
      expect(result.current.scores.p2[11]).toBeUndefined()
      expect(finalizarRondaLibre).not.toHaveBeenCalled()
      expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_FINALIZAR_SIN_SERVIDOR.title }))
    })
    it('se sabe que NO es cruce (ronda libre suelta o torneo sin llave): cierra como siempre', async () => {
      for (const torneo of [null, { ...CRUCE, esCruceDeLlave: false }]) {
        vi.clearAllMocks()
        finalizarRondaLibre.mockResolvedValue({ finalizada: true, error: null })
        fetchEstadoRondaLibre.mockResolvedValue('en_curso')
        guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: null, tarjeta: {} })
        const { result } = montar({ ronda, torneo })
        await act(async () => { await result.current.fin.finalizeRound() })
        await act(async () => { await result.current.fin.finalizeRound() })
        expect(finalizarRondaLibre).toHaveBeenCalled()
      }
    })
    it('el último hoyo en pantalla que el cierre del cruce confirma recibe el par gris (y solo ese, solo a quien lo recibe)', async () => {
      const cruce = { sinTerminar: true, hoyoConfirmado: 18, reciben: ['p1'], matchAlCerrar: null, quedoEnElHoyo: 17 }
      const { result } = montar({ ronda, torneo: { ...CRUCE, esCruceDeLlave: true }, cruce })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(result.current.scores.p1[18]).toBe(PAR[18])
      expect(result.current.scores.p2[18]).toBeUndefined()
      expect(result.current.scores.p2[11]).toBeUndefined()
      expect(finalizarRondaLibre).toHaveBeenCalledWith(cliente, 'ABC', { jugadorId: 'p1' })
    })
  })

  it('segundo tap: rellena con par SÓLO los hoyos de la ronda, guarda a todos, historial por jugador con cuenta, cierra y navega', async () => {
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })

    // Relleno: p1 le faltaba el 18, p2 los 11..18. Nadie recibe hoyos 1..9.
    expect(result.current.scores.p1[18]).toBe(5)
    expect(result.current.scores.p2[18]).toBe(5)
    expect(result.current.scores.p1[1]).toBeUndefined()
    // Un solo envío (respalda, marca pendiente y clasifica errores en useGrupoScoreSave) con lo rellenado.
    expect(enviarPendientes).toHaveBeenCalledTimes(1)
    expect(enviarPendientes).toHaveBeenCalledWith(result.current.scores, { reintentarRechazados: true })
    expect(enviarPendientes.mock.calls[0][0]?.p2[18]).toBe(5)

    // Historial: sólo p1 (su propia tarjeta; p2 es invitado), con id para avisar al coach.
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    const [, input] = guardarTarjetaEnHistorial.mock.calls[0] as unknown as [unknown, Record<string, unknown>]
    expect(input).toMatchObject({ userId: 'u1', hoyos: back9 })
    expect((input.scores as Record<number, number>)[18]).toBe(5)
    // El error del RPC se reporta con contexto propio (antes: `.then(() => {})` lo descartaba).
    expect(recalcularIndiceGolfers).toHaveBeenCalledWith(cliente, 'u1', {
      context: 'score_grupo_finalize.calcular_indice',
      level: 'warning',
      meta: { codigo: 'ABC', userId: 'u1' },
    })
    expect(actualizarNivelDelJugador).toHaveBeenCalledWith(cliente, 'u1')

    expect(finalizarRondaLibre).toHaveBeenCalledWith(cliente, 'ABC', { jugadorId: 'p1' })
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  it('skins: un hoyo con X no se rellena con par, la tarjeta no va al historial y la ronda se cierra', async () => {
    const { result } = montar({ ronda: { ...rondaBase, formato_juego: 'skins' }, fuera: { p1: { 18: true }, p2: { 11: true } } })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.scores.p1[18]).toBeUndefined() // X: sin golpes, nunca par
    expect(result.current.scores.p2[11]).toBeUndefined()
    // Sin X ni score: queda sin anotar (un par inventado decidiría un hoyo con plata; spec «Pozo y liquidación»).
    expect(result.current.scores.p2[12]).toBeUndefined()
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).toHaveBeenCalledWith(cliente, 'ABC', { jugadorId: 'p1' })
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  it('skins: solo el hoyo en pantalla que alguien anotó lleva par; los demás vacíos quedan sin resolver', async () => {
    const scores = { p1: { 16: 4, 17: 5, 18: 4 }, p2: { 16: 5 } }
    const { result } = montar({
      ronda: { ...rondaBase, formato_juego: 'skins' }, scores,
      timba: { retiros: {}, enviarMarcas: vi.fn(async () => true), hoyoEnPantalla: 18 },
    })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.scores.p2).toEqual({ 16: 5, 18: 5 }) // par del 18 en la cancha de prueba: 5
    expect(finalizarRondaLibre).toHaveBeenCalled()
  })

  it('skins: con solo una X en el hoyo en pantalla, el hoyo se jugó y quien falta lleva par (lo mismo que avisa la hoja)', async () => {
    // Vuelta 2 Fable (P1): el cierre veía solo la X propia; la de Ana no contaba y el 18 quedaba vacío para Beto.
    const scores = { p1: { 16: 4, 17: 5 }, p2: { 16: 5, 17: 5 } }
    const { result } = montar({
      ronda: { ...rondaBase, formato_juego: 'skins' }, scores, fuera: { p1: { 18: true } },
      timba: { retiros: {}, enviarMarcas: vi.fn(async () => true), hoyoEnPantalla: 18 },
    })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.scores.p1[18]).toBeUndefined() // la X de Ana sigue sin golpes
    expect(result.current.scores.p2[18]).toBe(5) // par del 18
  })

  it('skins: con puntos especiales sin enviar NO cierra y lo avisa; enviados, cierra', async () => {
    const skins = { ...rondaBase, formato_juego: 'skins' }
    const sinEnviar = vi.fn(async () => false)
    const r1 = montar({ ronda: skins, enviarMarcas: sinEnviar }).result
    await act(async () => { await r1.current.fin.finalizeRound() })
    await act(async () => { await r1.current.fin.finalizeRound() })
    expect(sinEnviar).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Hay puntos especiales sin enviar', type: 'error' }))

    const enviadas = vi.fn(async () => true)
    const r2 = montar({ ronda: skins, enviarMarcas: enviadas }).result
    await act(async () => { await r2.current.fin.finalizeRound() })
    await act(async () => { await r2.current.fin.finalizeRound() })
    expect(enviadas).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).toHaveBeenCalledWith(cliente, 'ABC', { jugadorId: 'p1' })
  })

  it('P0 01-oct: otro jugador CON CUENTA no recibe la tarjeta en su historial y la ronda se cierra igual', async () => {
    // Antes: se insertaba la de Carla con la sesión de Ana → RLS 42501 → "Error guardando
    // tarjeta" y la ronda nunca cerraba. Ahora sólo la propia; la de Carla, con su confirmación.
    const ronda = { ...rondaBase, ronda_libre_jugadores: [...rondaBase.ronda_libre_jugadores, { id: 'p3', nombre: 'Carla', user_id: 'u3', scores: {} }] }
    const { result } = montar({ ronda, scores: { p1: { 10: 4 }, p2: { 10: 5 }, p3: { 10: 4 } } })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect((guardarTarjetaEnHistorial.mock.calls[0] as unknown as [unknown, Record<string, unknown>])[1]).toMatchObject({ userId: 'u1' })
    expect(recalcularIndiceGolfers).not.toHaveBeenCalledWith(cliente, 'u3', expect.anything())
    expect(enviarPendientes).toHaveBeenCalledWith(expect.objectContaining({ p3: expect.objectContaining({ 10: 4 }) }), { reintentarRechazados: true }) // sus golpes sí se guardan
    expect(finalizarRondaLibre).toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  it.each([['en_curso'], ['finalizada']])('torneo que no afecta estadísticas (`no_cuenta`, ronda %s): cierra sin error, sin índice ni coach', async (estado) => {
    fetchEstadoRondaLibre.mockResolvedValue(estado)
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'no_cuenta', tarjeta: {} })
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(recalcularIndiceGolfers).not.toHaveBeenCalled()
    expect(actualizarNivelDelJugador).not.toHaveBeenCalled()
    expect(avisarAlCoachRondaNueva).not.toHaveBeenCalled()
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  it('tarjeta propia nueva: avisa al coach (plan-outcome), igual que el individual', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h9', tarjeta: {} })
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(avisarAlCoachRondaNueva).toHaveBeenCalledWith('h9')
  })

  // PR #763 vuelta 5: antes volvía sin historial ni índice; si se cerraba entre la lectura y el envío,
  // sí los guardaba. Ahora los dos caminos son uno, como en el individual (useFinalizeRonda).
  it('ya finalizada desde otro dispositivo: no reescribe ni vuelve a cerrar, pero la tarjeta propia va al historial', async () => {
    fetchEstadoRondaLibre.mockResolvedValue('finalizada')
    respaldoSinSubir()
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith({ title: 'Esta ronda ya fue finalizada', type: 'info' })
    expect(enviarPendientes).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    const [, input] = guardarTarjetaEnHistorial.mock.calls[0] as unknown as [unknown, Record<string, unknown>]
    expect((input.scores as Record<number, number>)[18]).toBe(5)
    expect(recalcularIndiceGolfers).toHaveBeenCalledWith(cliente, 'u1', expect.anything())
    // El relleno con par es sólo para el historial: no queda en el teléfono como golpe anotado.
    expect(result.current.scores.p1[18]).toBeUndefined()
    // Lo que no subió del individual sale del banner y se guarda (vuelta 5, P2-1).
    expect(leerRespaldoPendiente('ABC', 'p1')).toEqual({ 18: 4 })
    expect(contarHoyosPendientes()).toBe(0)
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  it('tarjeta duplicada (el jugador ya finalizó desde su teléfono): sigue con los demás y cierra', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'duplicada', tarjeta: {} })
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'score_grupo_finalize_historical.duplicada', level: 'info' }))
    // Si el primer intento venció el plazo y el INSERT llegó después, nadie recalculó.
    expect(recalcularIndiceGolfers).toHaveBeenCalledWith(cliente, 'u1', expect.anything())
    expect(actualizarNivelDelJugador).toHaveBeenCalledWith(cliente, 'u1')
    expect(avisarAlCoachRondaNueva).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).toHaveBeenCalled()
  })

  it('sin servidor (caída 04-oct): NO cierra la ronda a medias, avisa y deja reintentar', async () => {
    pendientes.hay = true // el envío no llegó: lo pendiente sigue en el teléfono
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(enviarPendientes).toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('Auth caído: sin identidad del marcador NO se cierra la ronda (antes se cerraba sin su tarjeta)', async () => {
    const { result } = montar({ authUserId: null })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('quedan golpes de equipo pendientes que no llegan: no cierra', async () => {
    pendientes.hay = true
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(enviarPendientes).toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('la ronda ya no existe (el creador la descartó): lo dice, no culpa a la señal, y sale al inicio', async () => {
    fetchEstadoRondaLibre.mockResolvedValue('no_existe')
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Esta ronda ya no existe' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(push).toHaveBeenCalledWith('/dashboard')
    expect(limpiarCopiaLocalDeRonda).toHaveBeenCalledWith('ABC')
    expect(enviarPendientes).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('sin respuesta sobre el estado (null): no rellena hoyos con par ni cierra, y deja reintentar', async () => {
    fetchEstadoRondaLibre.mockResolvedValue(null)
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.scores.p1[18]).toBeUndefined()
    expect(enviarPendientes).not.toHaveBeenCalled()
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('scramble sin equipos cargados: no cierra ni guarda historial, avisa y deja reintentar', async () => {
    const { result } = montar({ ronda: { ...rondaBase, formato_juego: 'scramble' }, teamEquipos: [] })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(result.current.fin.finalizing).toBe(false)
  })

  // postgrest-js no lanza sin red: devuelve `code: ''`. Un 5xx trae su propio código.
  it.each(['SIN_RESPUESTA', '', '503'])('el cierre sin respuesta firme (code "%s"): no navega a "terminada" en falso y deja reintentar', async (code) => {
    finalizarRondaLibre.mockResolvedValue({ finalizada: false, error: { code } })
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(push).not.toHaveBeenCalled()
    expect(result.current.fin.finalizing).toBe(false)
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
  })

  it.each([
    ['tarjeta_de_otro_anotador', 'No se finalizó'],
    ['sin sesión', 'Inicia sesión para finalizar'],
  ])('tarjeta de torneo: el cierre rechazado con "%s" no navega a «terminada», avisa y no reporta error', async (details, titulo) => {
    finalizarRondaLibre.mockResolvedValue({ finalizada: false, error: { code: 'P0003', details } })
    const alCambiarElAnotador = vi.fn()
    const { result } = montar({ anotadorDeLaTarjeta: { turnoPintado: null, alCambiarElAnotador } })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(push).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: titulo }))
    expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'score_grupo_finalize_update_estado' }))
    expect(cerrarCopiaLocalAlFinalizar).not.toHaveBeenCalled()
    // Otro anotador: la pantalla relee quién anota; sin sesión no hay nada que releer.
    expect(alCambiarElAnotador).toHaveBeenCalledTimes(details === 'tarjeta_de_otro_anotador' ? 1 : 0)
  })

  it('cierre exitoso borra la copia local del scorer de grupo', async () => {
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(cerrarCopiaLocalAlFinalizar).toHaveBeenCalledWith('ABC')
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
  })

  // PR #763 vuelta 4: el creador anotó sin señal en el individual y finalizó desde el de grupo.
  // Finalizar no borra esos golpes (la ronda se puede reabrir): salen del banner y se guardan.
  it('finalizar no borra el respaldo sin subir del scorer individual: lo marca de ronda cerrada', async () => {
    localStorage.setItem(claveDelRespaldo('ABC', 'p1'), JSON.stringify({ scores: { 18: 4 }, timestamp: Date.now(), sincronizado: false, codigoRonda: 'ABC', jugadorId: 'p1' }))
    localStorage.setItem('ronda_grupo_ABC', JSON.stringify({ p1: { 10: 4 } }))
    expect(contarHoyosPendientes()).toBe(1)
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    expect(leerRespaldoPendiente('ABC', 'p1')).toEqual({ 18: 4 })
    expect(contarHoyosPendientes()).toBe(0)
    expect(localStorage.getItem('ronda_grupo_ABC')).toBeNull()
  })

  // PR #763 vuelta 4: B cerró la ronda mientras A anotaba. Los golpes de A quedan pendientes en su
  // teléfono (P0002), pero eso no es falta de señal: A no ve "sin servidor" y su tarjeta va al historial.
  it('la ronda la cerró otro (P0002 al enviar): no avisa "sin servidor", la tarjeta va al historial y NO se vuelve a cerrar', async () => {
    enviarPendientes.mockResolvedValueOnce({ estado: 'ronda_cerrada', rechazadas: [] })
    pendientes.hay = true
    respaldoSinSubir()
    localStorage.setItem('ronda_grupo_pendientes_ABC', JSON.stringify({ p1: { 18: 5 } }))
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    // Vuelta 5 (P3-2): si la reabrieron entre medio, cerrar dejaría fuera lo que no subió y lo borraría.
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(cerrarCopiaLocalAlFinalizar).not.toHaveBeenCalled()
    expect(localStorage.getItem('ronda_grupo_pendientes_ABC')).not.toBeNull()
    expect(leerRespaldoPendiente('ABC', 'p1')).toEqual({ 18: 4 })
    expect(contarHoyosPendientes()).toBe(0)
  })

  it('sesión perdida en plena ronda: Finalizar no cierra y pide iniciar sesión (no "sin conexión")', async () => {
    enviarPendientes.mockResolvedValueOnce({ estado: 'ronda_abierta', rechazadas: [], sesionPerdida: true })
    pendientes.hay = true
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith({
      type: 'error', duration: 7000,
      title: 'Tu sesión se cerró',
      message: 'Inicia sesión para finalizar. Tus golpes quedaron en este teléfono.',
    })
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    pendientes.hay = false
  })

  it('scramble con la ronda cerrada por otro (envío de equipos P0002): tampoco avisa "sin servidor"', async () => {
    enviarPendientes.mockResolvedValueOnce({ estado: 'ronda_cerrada', rechazadas: [] })
    pendientes.hay = true
    const equipos = [{ id: 'e1', nombre: 'E1', jugadorIds: ['p1', 'p2'], scores: Object.fromEntries(back9.map(h => [String(h), PAR[h]])) }]
    localStorage.setItem('ronda_grupo_pendientes_ABC', JSON.stringify({ 'eq:e1': { 18: 5 } }))
    const { result } = montar({ ronda: { ...rondaBase, formato_juego: 'scramble' }, teamEquipos: equipos })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(guardarTarjetaEnHistorial).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    // La copia local (golpes del equipo sin subir) queda: la ronda no se cerró desde acá.
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(localStorage.getItem('ronda_grupo_pendientes_ABC')).toBe(JSON.stringify({ 'eq:e1': { 18: 5 } }))
  })

  it('la ronda se borró al enviar: no sigue (el envío ya avisó, limpió y saca al marcador)', async () => {
    enviarPendientes.mockResolvedValueOnce({ estado: 'ronda_borrada', rechazadas: [] })
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('inverso: con pendientes y la ronda abierta (sin señal) sigue avisando y no cierra', async () => {
    pendientes.hay = true
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('error al insertar el historial: toast, el botón vuelve a estar disponible y NO cierra la ronda', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: '42501' }, tarjeta: {} })
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error guardando tu tarjeta' }))
    expect(result.current.fin.finalizing).toBe(false)
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    // La redirección de ronda cerrada de la página lleva a la ronda terminada, no a la copa (Fable LB-I P1-1).
    expect(result.current.fin.historialPendiente).toBe(true)
    // Reintentar con éxito lo apaga.
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'insertada', id: 'h1', tarjeta: {} })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.fin.historialPendiente).toBe(false)
  })

  it('la descartaron mientras se guardaba (P0001): «Esta ronda ya no existe», limpia lo local y va al dashboard sin cerrar', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: 'P0001', message: 'RONDA_NOT_FOUND' }, tarjeta: {} })
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Esta ronda ya no existe' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Error guardando tu tarjeta' }))
    expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'score_grupo_finalize_historical' }))
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/dashboard')
    expect(limpiarCopiaLocalDeRonda).toHaveBeenCalledWith('ABC')
    expect(confirmarRondaBorrada).toHaveBeenCalledWith(expect.anything(), 'ABC')
  })

  // P0001 con la ronda en pie = al marcador lo sacaron de la ronda (borrado del torneo o retiro). Quien sigue a
  // cargo del scorer (creó o administra la ronda) recarga y cierra; el resto no tiene nada que reintentar.
  it.each([
    ['ronda_viva', { admin_user_id: 'u1' }, 'Este grupo cambió', 'Recarga la ronda y vuelve a tocar Finalizar.'],
    ['ronda_viva', { creador_id: 'u1' }, 'Este grupo cambió', 'Recarga la ronda y vuelve a tocar Finalizar.'],
    ['ronda_viva', { admin_user_id: 'otro' }, 'Ya no estás en esta ronda', 'Habla con quien organiza. Tus golpes siguen en este teléfono.'],
    ['ronda_cerrada', { admin_user_id: 'u1' }, 'Ya no estás en esta ronda', 'Habla con quien organiza. Tus golpes siguen en este teléfono.'],
  ])('P0001 con %s (%o): «%s»; no limpia lo local, no sale ni cierra', async (veredicto, cargo, title, message) => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: 'P0001', message: 'RONDA_NOT_FOUND' }, tarjeta: {} })
    confirmarRondaBorrada.mockResolvedValueOnce(veredicto)
    const ronda = { ...rondaBase, ...cargo }
    const { result } = montar({ ronda })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title, message }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Error guardando tu tarjeta' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Esta ronda ya no existe' }))
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ code: 'P0001' }), expect.objectContaining({ context: 'score_grupo_finalize_historical' }))
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('la ronda la cerró otro (P0002 al enviar) y la tarjeta da P0001 con la ronda cerrada: «Ya no estás en esta ronda», sin ir al resultado ni toast genérico', async () => {
    enviarPendientes.mockResolvedValueOnce({ estado: 'ronda_cerrada', rechazadas: [] })
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: 'P0001', message: 'RONDA_NOT_FOUND' }, tarjeta: {} })
    confirmarRondaBorrada.mockResolvedValueOnce('ronda_cerrada')
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ya no estás en esta ronda' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Error guardando tu tarjeta' }))
    expect(push).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
  })

  it('P0001 sin señal para confirmar: aviso sin servidor; no limpia lo local ni sale', async () => {
    guardarTarjetaEnHistorial.mockResolvedValue({ status: 'error', error: { code: 'P0001', message: 'RONDA_NOT_FOUND' }, tarjeta: {} })
    confirmarRondaBorrada.mockResolvedValueOnce('sin_senal')
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo finalizar todavía' }))
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Esta ronda ya no existe' }))
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.fin.finalizing).toBe(false)
  })

  it('scramble: el historial del jugador lleva el score del EQUIPO', async () => {
    const ronda = { ...rondaBase, formato_juego: 'scramble' }
    const teamScores = { '10': 4, '11': 3, '12': 4, '13': 4, '14': 3, '15': 4, '16': 4, '17': 5, '18': 4 }
    const { result } = montar({ ronda, teamEquipos: [{ id: 'e1', nombre: 'E', handicap_equipo: null, scores: teamScores, jugadorIds: ['p1', 'p2'], jugadorNombres: ['Ana', 'Beto'] }] })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    const [, input] = guardarTarjetaEnHistorial.mock.calls[0] as unknown as [unknown, Record<string, unknown>]
    expect(input.scores).toBe(teamScores)
  })

  it('scramble de equipos de club: la tarjeta del equipo no va al historial del anotador, ni índice ni coach, y cierra', async () => {
    const ronda = { ...rondaBase, formato_juego: 'scramble' }
    const teamScores = { '10': 4, '11': 3, '12': 4, '13': 4, '14': 3, '15': 4, '16': 4, '17': 5, '18': 4 }
    const { result } = montar({ ronda, teamEquipos: [
      { id: 'e1', nombre: 'Los Tigres', handicap_equipo: 8, scores: teamScores, jugadorIds: ['p1'], jugadorNombres: ['Ana'], handicap_origen: 'club' },
      { id: 'e2', nombre: 'Los Pumas', handicap_equipo: 12, scores: teamScores, jugadorIds: [], jugadorNombres: [], handicap_origen: 'club' },
    ] })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
    expect(recalcularIndiceGolfers).not.toHaveBeenCalled()
    expect(avisarAlCoachRondaNueva).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('#602 scramble: completa con par los hoyos del EQUIPO y NO inventa tarjetas individuales', async () => {
    const ronda = { ...rondaBase, formato_juego: 'scramble' }
    // El marcador no tocó +/- en el 18: el equipo no tiene score ahí.
    const teamScores = { '10': 4, '11': 3, '12': 4, '13': 4, '14': 3, '15': 4, '16': 4, '17': 5 }
    const equipo = { id: 'e1', nombre: 'E', handicap_equipo: 8, scores: teamScores, jugadorIds: ['p1', 'p2'], jugadorNombres: ['Ana', 'Beto'] }
    const { result } = montar({ ronda, scores: {}, teamEquipos: [equipo] })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })

    // Un celular («Yo anoto todos»): sin lista de excluidos, se rellenan todos los equipos (sin cambio).
    expect(completarEquiposConPar).toHaveBeenCalledWith([equipo], back9)
    // Las tarjetas individuales siguen vacías: ni se rellenan ni se envían.
    expect(result.current.scores).toEqual({})
    // Lo del equipo (incluido el 18 = par) sale por los pendientes antes de cerrar; ninguna tarjeta individual.
    expect(enviarPendientes).toHaveBeenCalledWith(undefined, { reintentarRechazados: true })
    const [, input] = guardarTarjetaEnHistorial.mock.calls[0] as unknown as [unknown, Record<string, unknown>]
    expect((input.scores as Record<string, number>)['18']).toBe(5)
    expect(finalizarRondaLibre).toHaveBeenCalled()
  })

  it('#602 stroke play: no toca equipos (completarEquiposConPar no se llama)', async () => {
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(completarEquiposConPar).not.toHaveBeenCalled()
    expect(enviarPendientes).toHaveBeenCalledWith(expect.objectContaining({ p1: expect.any(Object), p2: expect.any(Object) }), { reintentarRechazados: true })
  })

  it('un segundo finalizar mientras hay uno en vuelo no corre el flujo dos veces', async () => {
    let resolver: (v: string) => void = () => {}
    fetchEstadoRondaLibre.mockImplementationOnce(() => new Promise<string>(r => { resolver = r }))
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    let primera: Promise<void> = Promise.resolve()
    act(() => { primera = result.current.fin.finalizeRound() })
    expect(result.current.fin.finalizing).toBe(true)
    await act(async () => { await result.current.fin.finalizeRound() }) // ignorado
    await act(async () => { resolver('en_curso'); await primera })
    expect(fetchEstadoRondaLibre).toHaveBeenCalledTimes(1)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('descartar: cierra el modal, llama al RPC y va al dashboard; si falla, toast y botón de vuelta', async () => {
    const { result } = montar()
    act(() => { result.current.fin.setShowDiscardConfirm(true) })
    await act(async () => { await result.current.fin.discardRound() })
    expect(descartarRondaLibre).toHaveBeenCalledWith(cliente, 'ABC')
    expect(result.current.fin.showDiscardConfirm).toBe(false)
    expect(push).toHaveBeenCalledWith('/dashboard?discarded=1')

    push.mockClear()
    descartarRondaLibre.mockResolvedValueOnce({ error: 'Solo quien creó la ronda puede descartarla.', noExiste: false, cerrada: false })
    const { result: r2 } = montar()
    await act(async () => { await r2.current.fin.discardRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', message: 'Solo quien creó la ronda puede descartarla.' }))
    expect(r2.current.fin.discarding).toBe(false)
    expect(push).not.toHaveBeenCalled()
  })

  // PR #759: el servidor borró la ronda pero la respuesta se perdió; el reintento recibe P0001.
  it('descartar con la ronda ya borrada (noExiste): limpia y va al dashboard como un descarte exitoso', async () => {
    descartarRondaLibre.mockResolvedValueOnce({ error: 'Esta ronda ya no existe.', noExiste: true, cerrada: false })
    const { result } = montar()
    await act(async () => { await result.current.fin.discardRound() })
    expect(limpiarCopiaLocalDeRonda).toHaveBeenCalledWith('ABC')
    expect(push).toHaveBeenCalledWith('/dashboard?discarded=1')
    expect(addToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
  })

  // 24-nov: el servidor dijo que la ronda ya no se descarta (cerrada, o con una tarjeta en un historial).
  it('descartar rechazado por cerrada: toast, no sale y no se vuelve a ofrecer ni a llamar al servidor', async () => {
    descartarRondaLibre.mockResolvedValueOnce({ error: 'Ya hay una tarjeta de esta ronda en un historial: no se puede descartar.', noExiste: false, cerrada: true })
    const { result } = montar()
    expect(result.current.fin.descarteCerrado).toBe(false)
    await act(async () => { await result.current.fin.discardRound() })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', message: 'Ya hay una tarjeta de esta ronda en un historial: no se puede descartar.' }))
    expect(result.current.fin.descarteCerrado).toBe(true)
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    await act(async () => { await result.current.fin.discardRound() })
    expect(descartarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('descartar sin red no cierra el descarte: se puede reintentar', async () => {
    descartarRondaLibre.mockResolvedValueOnce({ error: 'No se pudo descartar la ronda. Intenta de nuevo.', noExiste: false, cerrada: false })
    const { result } = montar()
    await act(async () => { await result.current.fin.discardRound() })
    expect(result.current.fin.descarteCerrado).toBe(false)
  })

  it('inverso: descartar sin red no limpia ni sale', async () => {
    descartarRondaLibre.mockResolvedValueOnce({ error: 'No se pudo descartar la ronda. Intenta de nuevo.', noExiste: false, cerrada: false })
    const { result } = montar()
    await act(async () => { await result.current.fin.discardRound() })
    expect(limpiarCopiaLocalDeRonda).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  describe('Timba libre', () => {
    it('al cerrar solo rellena el hoyo en pantalla si alguien ya lo anotó: el resto sin score es "no jugó" (regla 26-oct)', async () => {
      const enviarMarcas = vi.fn(async () => true)
      const { result } = montar({ timba: { retiros: { p2: 14 }, enviarMarcas, hoyoEnPantalla: 18 } })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      // Nadie anotó el 18 en pantalla: no se jugó, nadie recibe par ahí.
      expect(result.current.scores.p1[18]).toBeUndefined()
      // Beto (p2) se retiró desde el 14: ni sus hoyos previos sin anotar ni el 18 reciben par.
      expect(result.current.scores.p2[13]).toBeUndefined()
      expect(result.current.scores.p2[18]).toBeUndefined()
      expect(enviarMarcas).toHaveBeenCalledTimes(1)
      expect(finalizarRondaLibre).toHaveBeenCalled()
    })

    it('sin retiro: el que no anotó del 11 al 17 los pierde (sin par inventado) y el 18 en pantalla sí lleva par', async () => {
      // Ana ya anotó el 18 en pantalla: se jugó, y el par gris de Beto se rellena.
      const scores = { p1: { 10: 4, 11: 3, 12: 4, 13: 4, 14: 3, 15: 4, 16: 4, 17: 5, 18: 6 }, p2: { 10: 5 } }
      const { result } = montar({ scores, timba: { retiros: {}, enviarMarcas: vi.fn(async () => true), hoyoEnPantalla: 18 } })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(result.current.scores.p2).toEqual({ 10: 5, 18: 5 })
      expect(finalizarRondaLibre).toHaveBeenCalled()
    })

    it('la tarjeta propia al historial lleva el hoyo del retiro (para no subir lo anotado después)', async () => {
      const { result } = montar({ timba: { retiros: { p1: 16 }, enviarMarcas: vi.fn(async () => true), hoyoEnPantalla: 18 } })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      const [, input] = guardarTarjetaEnHistorial.mock.calls[0] as unknown as [unknown, Record<string, unknown>]
      expect(input.retiradoDesde).toBe(16)
    })

    it('con puntos especiales sin enviar NO cierra y lo avisa', async () => {
      const enviarMarcas = vi.fn(async () => false)
      const { result } = montar({ timba: { retiros: {}, enviarMarcas, hoyoEnPantalla: 18 } })
      await act(async () => { await result.current.fin.finalizeRound() })
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(enviarMarcas).toHaveBeenCalledTimes(1)
      expect(finalizarRondaLibre).not.toHaveBeenCalled()
      expect(guardarTarjetaEnHistorial).not.toHaveBeenCalled()
      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Hay puntos especiales sin enviar', type: 'error' }))
    })
  })
})

// P0 24-nov (E2E scramble): «Descartar ronda» seguía activo mientras decía «Finalizando…» y borraba la ronda; el cierre
// caía en RONDA_NOT_FOUND y el marcador en «Ronda no encontrada». Finalizar y descartar se excluyen, también en el mismo tick.
describe('useFinalizeGrupo — finalizar y descartar se excluyen', () => {
  it('descartar mientras se finaliza (cierre lento) no borra la ronda y el cierre termina', async () => {
    let cerrar: (v: { finalizada: boolean; error: unknown }) => void = () => {}
    finalizarRondaLibre.mockImplementationOnce(() => new Promise(r => { cerrar = r }))
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    let cierre: Promise<void> = Promise.resolve()
    await act(async () => { cierre = result.current.fin.finalizeRound() })
    expect(result.current.fin.finalizing).toBe(true)
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    act(() => { result.current.fin.setShowDiscardConfirm(true) })
    await act(async () => { await result.current.fin.discardRound() })
    expect(descartarRondaLibre).not.toHaveBeenCalled()
    expect(result.current.fin.discarding).toBe(false)
    await act(async () => { cerrar({ finalizada: true, error: null }); await cierre })
    expect(push).toHaveBeenCalledWith('/ronda-libre/ABC?finished=true')
    expect(push).not.toHaveBeenCalledWith('/dashboard?discarded=1')
  })

  it('finalizar en el mismo tick que se confirma el cierre: descartar no corre', async () => {
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => {
      const a = result.current.fin.finalizeRound()
      const b = result.current.fin.discardRound()
      await Promise.all([a, b])
    })
    expect(descartarRondaLibre).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('finalizar mientras se descarta no lee, no envía ni cierra (ni abre la hoja)', async () => {
    let descartar: (v: { error: string | null; noExiste: boolean; cerrada: boolean }) => void = () => {}
    descartarRondaLibre.mockImplementationOnce(() => new Promise(r => { descartar = r }))
    const { result } = montar()
    let descarte: Promise<void> = Promise.resolve()
    await act(async () => { descarte = result.current.fin.discardRound() })
    expect(result.current.fin.discarding).toBe(true)
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.fin.confirmFinalize).toBe(false)
    await act(async () => { descartar({ error: null, noExiste: false, cerrada: false }); await descarte })
    expect(fetchEstadoRondaLibre).not.toHaveBeenCalled()
    expect(enviarPendientes).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('descartar y confirmar el cierre en el mismo tick: el cierre no corre', async () => {
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => {
      const b = result.current.fin.discardRound()
      const a = result.current.fin.finalizeRound()
      await Promise.all([a, b])
    })
    expect(descartarRondaLibre).toHaveBeenCalledTimes(1)
    expect(fetchEstadoRondaLibre).not.toHaveBeenCalled()
    expect(finalizarRondaLibre).not.toHaveBeenCalled()
  })

  it('descartar que falla libera: después se puede finalizar', async () => {
    descartarRondaLibre.mockResolvedValueOnce({ error: 'No se pudo descartar la ronda. Intenta de nuevo.', noExiste: false, cerrada: false })
    const { result } = montar()
    await act(async () => { await result.current.fin.discardRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
  })

  it('descarte sin respuesta del servidor: vence el plazo, se suelta y Finalizar abre la hoja', async () => {
    const real = await vi.importActual<typeof import('@/lib/data/ronda-libre-cierre')>('@/lib/data/ronda-libre-cierre')
    descartarRondaLibre.mockImplementationOnce(((_sb: unknown, codigo: string) =>
      real.descartarRondaLibre({ rpc: () => new Promise(() => {}) } as never, codigo)) as never)
    vi.useFakeTimers()
    try {
      const { result } = montar()
      await act(async () => { void result.current.fin.discardRound() })
      expect(result.current.fin.discarding).toBe(true)
      await act(async () => { await vi.advanceTimersByTimeAsync(PLAZO_GUARDADO_MS) })
      expect(result.current.fin.discarding).toBe(false)
      expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', message: 'No se pudo descartar la ronda. Intenta de nuevo.' }))
      await act(async () => { await result.current.fin.finalizeRound() })
      expect(result.current.fin.confirmFinalize).toBe(true)
    } finally { vi.useRealTimers() }
  })

  it('un cierre que no salió (sin servidor) libera: después se puede descartar', async () => {
    fetchEstadoRondaLibre.mockResolvedValueOnce(null)
    const { result } = montar()
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(result.current.fin.finalizing).toBe(false)
    await act(async () => { await result.current.fin.discardRound() })
    expect(descartarRondaLibre).toHaveBeenCalledTimes(1)
  })
})

describe('useFinalizeGrupo — hándicap de equipo de club (neto)', () => {
  const ronda = { ...rondaBase, formato_juego: 'scramble', modo_juego: 'neto' }
  const teamScores = { '10': 4, '11': 3, '12': 4, '13': 4, '14': 3, '15': 4, '16': 4, '17': 5, '18': 4 }
  const equipos = [{ id: 'e1', nombre: 'Los Tigres', handicap_equipo: null, scores: teamScores, jugadorIds: ['p1'], jugadorNombres: ['Ana'], handicap_origen: 'club' }]

  it('falta: el primer toque lo pide y no abre la hoja de finalizar ni toca el servidor', async () => {
    const pedirSiFalta = vi.fn(() => true)
    const { result } = montar({ ronda, teamEquipos: equipos, handicap: { pedirSiFalta } })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(pedirSiFalta).toHaveBeenCalledWith(equipos)
    expect(result.current.fin.confirmFinalize).toBe(false)
    expect(fetchEstadoRondaLibre).not.toHaveBeenCalled()
  })

  it('el servidor rechaza con falta_handicap_equipo: NO va a «terminada»; lo pide o avisa y se puede reintentar', async () => {
    finalizarRondaLibre.mockResolvedValue({ finalizada: false, error: { code: 'P0003', details: 'falta_handicap_equipo', message: 'RONDA_FORBIDDEN' } })
    // La lista local está atrasada (no ve que falta): el pre-chequeo deja pasar y avisa al rebotar.
    const pedirSiFalta = vi.fn(() => false)
    const recargar = vi.fn(async () => {})
    const { result } = montar({ ronda, teamEquipos: equipos.map(e => ({ ...e, handicap_equipo: 8 })), handicap: { pedirSiFalta }, recargar })
    await act(async () => { await result.current.fin.finalizeRound() })
    await act(async () => { await result.current.fin.finalizeRound() })
    expect(finalizarRondaLibre).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Falta el hándicap de un equipo', type: 'error' }))
    expect(pedirSiFalta).toHaveBeenCalledTimes(2)
    // Lo local estaba atrasado: se relee la ronda para que aparezca «Poner hándicap» en el equipo que falta (Fable P2-3).
    expect(recargar).toHaveBeenCalledTimes(1)
    expect(result.current.fin.finalizing).toBe(false)
  })
})
