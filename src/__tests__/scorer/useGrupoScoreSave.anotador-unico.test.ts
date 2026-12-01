/**
 * Tarjeta de torneo con un anotador (migración 20261201100000), lado del teléfono:
 *  - la cola viaja con su turno (`p_turno`);
 *  - el centinela (error sintético `anotador_desactivado`) saca los golpes de la cola (ya están como tardíos), marca la
 *    entrega y avisa a la pantalla; sin reintento, sin «guardado», sin aviso de sesión;
 *  - P0003 `tarjeta_de_otro_anotador`: definitivo, los golpes se apartan en el teléfono (no se pierden);
 *  - con la escritura cortada no entra ningún golpe nuevo, y 'entregando' manda la cola YA.
 */
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useEstadoConRef } from '@/hooks/useEstadoConRef'
import { useGrupoScoreSave } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useGrupoScoreSave'
import {
  entregoTardios, hayPendientes, leerPendientes, leerRechazados, marcarPendientes, recordarTurnoDelAnotador, turnoDeLaCola,
} from '@/lib/ronda/score-storage'
import type { EstadoDelAnotador } from '@/golf/ronda-libre/permisos'

const saveRondaLibreScores = vi.fn()
const saveRondaEquiposScores = vi.fn()
vi.mock('@/lib/data/ronda-libre-scores', () => ({
  saveRondaLibreScores: (...a: unknown[]) => saveRondaLibreScores(...a),
  saveRondaEquiposScores: (...a: unknown[]) => saveRondaEquiposScores(...a),
  ERRCODE_SIN_RESPUESTA: 'SIN_RESPUESTA',
}))
const getSession = vi.fn(async () => ({ data: { session: { user: { id: 'u-a' } } }, error: null }))
const cliente = vi.hoisted(() => ({
  from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { estado: 'en_curso' }, error: null }) }) }) }),
  auth: { getSession: () => getSession() },
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => cliente }))
const addToast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => addToast(...a) }))
vi.mock('@/lib/ronda/helpers', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ronda/helpers')>()), haptic: vi.fn() }))

const COD = 'TOR1'
const ronda = {
  id: 'r1', codigo: COD, course_name: 'X', course_id: null, tees: 'azul', holes: 9, fecha: '2026-12-10', estado: 'en_curso',
  modo_juego: 'neto', formato_juego: 'stroke_play', hoyo_inicio: 1, admin_mode: true, admin_user_id: 'u-a', creador_id: 'u-org',
  anotador_turno: 0, grupos_de_torneo: [{ id: 'g1' }],
  ronda_libre_jugadores: [{ id: 'p1', nombre: 'Uno', user_id: null, scores: {} }, { id: 'p2', nombre: 'Dos', user_id: null, scores: {} }],
} as never

const DESACTIVADO = { code: 'P0003', message: 'anotador desactivado', details: 'anotador_desactivado' }
const AJENA = { code: 'P0003', message: 'RONDA_FORBIDDEN', details: 'tarjeta_de_otro_anotador' }

function montar(estadoInicial: EstadoDelAnotador = 'anota', alCambiarElAnotador = vi.fn()) {
  const r = renderHook(({ estado }: { estado: EstadoDelAnotador }) => {
    const [, setScores, scoresRef] = useEstadoConRef<Record<string, Record<number, number>>>({ p1: {}, p2: {} })
    return useGrupoScoreSave({
      ronda, codigo: COD, currentHole: 1, setScores, scoresRef, parMap: { 1: 4 },
      anotador: { estado, alCambiarElAnotador },
    })
  }, { initialProps: { estado: estadoInicial } })
  return { ...r, alCambiarElAnotador }
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  recordarTurnoDelAnotador(COD, 0)
  saveRondaLibreScores.mockReset()
  saveRondaLibreScores.mockResolvedValue({ error: null })
  saveRondaEquiposScores.mockReset()
  saveRondaEquiposScores.mockResolvedValue({ error: null })
  getSession.mockClear()
  addToast.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  recordarTurnoDelAnotador(COD, null)
})

describe('useGrupoScoreSave — tarjeta de torneo con un anotador', () => {
  it('la cola viaja con el turno de su primer golpe', async () => {
    marcarPendientes(COD, 'p1', { 1: 4 })
    recordarTurnoDelAnotador(COD, 3) // el turno vigente subió después: la cola sigue con el suyo
    const { result } = montar()
    await act(async () => { await result.current.saveAllScores() })
    expect(saveRondaLibreScores).toHaveBeenCalledWith(cliente, expect.objectContaining({ jugadorId: 'p1', turno: 0 }))
    expect(turnoDeLaCola(COD)).toBeNull()
  })

  it('centinela: sale de la cola sin reintento, marca la entrega y avisa; no es «guardado» ni sesión', async () => {
    saveRondaLibreScores.mockResolvedValue({ error: DESACTIVADO })
    marcarPendientes(COD, 'p1', { 1: 4 })
    marcarPendientes(COD, 'p2', { 1: 5 })
    const { result, alCambiarElAnotador } = montar()
    await act(async () => { await result.current.saveAllScores() })
    expect(saveRondaLibreScores).toHaveBeenCalledTimes(2)
    expect(hayPendientes(COD)).toBe(false)
    expect(leerRechazados(COD)).toEqual({})
    expect(entregoTardios(COD)).toBe(true)
    expect(alCambiarElAnotador).toHaveBeenCalledTimes(1)
    expect(result.current.saveStatus).toBe('idle')
    expect(result.current.guardados).toBe(0)
    expect(result.current.sesionPerdida).toBe(false)
    expect(result.current.pendienteDeEnvio).toBe(false)
    expect(getSession).not.toHaveBeenCalled()
    expect(addToast).not.toHaveBeenCalled()
    // Sin reintento: pasado el ciclo de 15 s no hay más envíos.
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect(saveRondaLibreScores).toHaveBeenCalledTimes(2)
  })

  it('P0003 tarjeta_de_otro_anotador: definitivo, los golpes quedan apartados en el teléfono y no es sesión', async () => {
    saveRondaLibreScores.mockResolvedValue({ error: AJENA })
    marcarPendientes(COD, 'p1', { 2: 6 })
    const { result, alCambiarElAnotador } = montar()
    let envio: Awaited<ReturnType<typeof result.current.saveAllScores>> | undefined
    await act(async () => { envio = await result.current.saveAllScores() })
    expect(saveRondaLibreScores).toHaveBeenCalledTimes(1)
    expect(hayPendientes(COD)).toBe(false)
    expect(leerRechazados(COD)).toEqual({ p1: { 2: 6 } })
    expect(entregoTardios(COD)).toBe(false)
    expect(alCambiarElAnotador).toHaveBeenCalledTimes(1)
    expect(result.current.sesionPerdida).toBe(false)
    // Con sesión válida (se mira una vez): de verdad es ajena. Finalizar la nombra.
    expect(getSession).toHaveBeenCalledTimes(1)
    expect(envio?.rechazadas).toEqual([{ id: 'p1', code: 'P0003' }])
    expect(envio?.otroAnotador).toBe(true)
    expect(addToast).not.toHaveBeenCalled()
  })

  it('Finalizar con el centinela en el envío: `otroAnotador` (el cierre no sigue); el envío siguiente ya no lo arrastra', async () => {
    saveRondaLibreScores.mockResolvedValue({ error: DESACTIVADO })
    const { result } = montar()
    let envio: Awaited<ReturnType<typeof result.current.saveAllScores>> | undefined
    await act(async () => { envio = await result.current.saveAllScores({ p1: { 1: 4 }, p2: { 1: 5 } }, { reintentarRechazados: true }) })
    // Sin rechazadas y con la cola vacía: sin `otroAnotador` el cierre seguía con la tarjeta vieja.
    expect(envio).toMatchObject({ estado: 'ronda_abierta', rechazadas: [], otroAnotador: true })
    expect(hayPendientes(COD)).toBe(false)
    saveRondaLibreScores.mockResolvedValue({ error: null })
    await act(async () => { envio = await result.current.saveAllScores({ p1: { 2: 4 } }) })
    expect(envio?.otroAnotador).toBe(false)
  })

  it('P0003 tarjeta_de_otro_anotador SIN sesión (auth.uid() NULL): es la sesión; los golpes siguen pendientes', async () => {
    saveRondaLibreScores.mockResolvedValue({ error: AJENA })
    getSession.mockResolvedValueOnce({ data: { session: null }, error: null } as never)
    marcarPendientes(COD, 'p1', { 2: 6 })
    const { result, alCambiarElAnotador } = montar()
    let envio: Awaited<ReturnType<typeof result.current.saveAllScores>> | undefined
    await act(async () => { envio = await result.current.saveAllScores() })
    expect(leerPendientes(COD)).toEqual({ p1: { 2: 6 } })
    expect(leerRechazados(COD)).toEqual({})
    expect(result.current.sesionPerdida).toBe(true)
    expect(envio?.sesionPerdida).toBe(true)
    expect(envio?.rechazadas).toEqual([])
    expect(alCambiarElAnotador).not.toHaveBeenCalled()
    // No se reintenta a los 400 ms (daría lo mismo): un solo envío.
    expect(saveRondaLibreScores).toHaveBeenCalledTimes(1)
  })

  it('equipos: el mismo centinela', async () => {
    saveRondaEquiposScores.mockResolvedValue({ error: DESACTIVADO })
    marcarPendientes(COD, 'eq:e1', { 1: 4 })
    const { result } = montar()
    await act(async () => { await result.current.saveAllScores() })
    expect(saveRondaEquiposScores).toHaveBeenCalledWith(cliente, expect.objectContaining({ equipoId: 'e1', turno: 0 }))
    expect(hayPendientes(COD)).toBe(false)
    expect(entregoTardios(COD)).toBe(true)
  })

  it('mezcla: uno entregado como tardío y otro sin red → lo que quedó sigue «sin enviar» y se reintenta', async () => {
    saveRondaLibreScores.mockImplementation(async (_c: unknown, i: { jugadorId: string }) =>
      ({ error: i.jugadorId === 'p1' ? DESACTIVADO : { code: 'SIN_RESPUESTA', message: 'plazo' } }))
    marcarPendientes(COD, 'p1', { 1: 4 })
    marcarPendientes(COD, 'p2', { 1: 5 })
    const { result } = montar()
    await act(async () => { await result.current.saveAllScores() })
    expect(leerPendientes(COD)).toEqual({ p2: { 1: 5 } })
    expect(result.current.pendienteDeEnvio).toBe(true)
    expect(result.current.saveStatus).toBe('error')
  })

  it('escritura cortada: un toque no anota ni deja pendiente', async () => {
    const { result } = montar('desactivado')
    act(() => { result.current.handleScoreChange('p1', 1, 0) })
    expect(hayPendientes(COD)).toBe(false)
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
    expect(saveRondaLibreScores).not.toHaveBeenCalled()
  })

  it('escritura cortada: saveAllScores con la copia de la pantalla no agrega golpes a la cola', async () => {
    const { result } = montar('desactivado')
    await act(async () => { await result.current.saveAllScores({ p1: { 1: 4 } }) })
    expect(saveRondaLibreScores).not.toHaveBeenCalled()
    expect(hayPendientes(COD)).toBe(false)
  })

  it('al pasar a «entregando» la cola sale YA (sin esperar el debounce ni el reintento)', async () => {
    saveRondaLibreScores.mockResolvedValue({ error: DESACTIVADO })
    marcarPendientes(COD, 'p1', { 4: 5 })
    const { rerender } = montar('anota')
    expect(saveRondaLibreScores).not.toHaveBeenCalled()
    await act(async () => { rerender({ estado: 'entregando' }); await vi.advanceTimersByTimeAsync(0) })
    expect(saveRondaLibreScores).toHaveBeenCalledWith(cliente, expect.objectContaining({ jugadorId: 'p1', turno: 0 }))
    expect(hayPendientes(COD)).toBe(false)
    expect(entregoTardios(COD)).toBe(true)
  })

  it('anotando: un toque deja el golpe pendiente con el turno vigente', async () => {
    recordarTurnoDelAnotador(COD, 2)
    const { result } = montar('anota')
    act(() => { result.current.handleScoreChange('p1', 1, 0) })
    expect(leerPendientes(COD)).toEqual({ p1: { 1: 4 } })
    expect(turnoDeLaCola(COD)).toBe(2)
  })
})

// Revisión Fable 3ª vuelta: el reenvío de confirmación (30 s / 180 s tras una caída) compara el turno VIGENTE, no el
// de anotar (que queda en el pintado, `turnoConQueSeAnota`). A→B→A entre que se agenda y que dispara: no reenvía.
describe('useGrupoScoreSave — reenvío de confirmación con la tarjeta que cambió de turno', () => {
  function montarConTurno() {
    return renderHook(({ turno }: { turno: number }) => {
      const [, setScores, scoresRef] = useEstadoConRef<Record<string, Record<number, number>>>({ p1: {}, p2: {} })
      return useGrupoScoreSave({
        ronda, codigo: COD, currentHole: 1, setScores, scoresRef, parMap: { 1: 4 },
        anotador: { estado: 'anota', alCambiarElAnotador: vi.fn(), turno },
      })
    }, { initialProps: { turno: 0 } })
  }
  async function caidaYVuelta(result: ReturnType<typeof montarConTurno>['result']) {
    saveRondaLibreScores.mockResolvedValue({ error: { code: 'SIN_RESPUESTA' } })
    act(() => { result.current.handleScoreChange('p1', 1, 1) })
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    saveRondaLibreScores.mockResolvedValue({ error: null })
    await act(async () => { await vi.advanceTimersByTimeAsync(15_100) })
    expect(hayPendientes(COD)).toBe(false)
    saveRondaLibreScores.mockClear()
  }

  it('el turno vigente no cambió: reenvía a los 30 s', async () => {
    const { result } = montarConTurno()
    await caidaYVuelta(result)
    await act(async () => { await vi.advanceTimersByTimeAsync(30_100) })
    expect(saveRondaLibreScores).toHaveBeenCalled()
  })

  it('el turno vigente subió (A→B→A) con el de anotar igual al pintado: no reenvía la copia vieja', async () => {
    const { result, rerender } = montarConTurno()
    await caidaYVuelta(result)
    rerender({ turno: 2 })
    await act(async () => { await vi.advanceTimersByTimeAsync(181_000) })
    expect(saveRondaLibreScores).not.toHaveBeenCalled()
  })
})
