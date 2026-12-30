import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { LoadRondaResult } from '@/app/ronda-libre/[codigo]/types'

const loadRondaLibre = vi.fn<(codigo: string) => Promise<LoadRondaResult>>()
const loadHcpConSesion = vi.fn()
vi.mock('@/lib/data/ronda-libre-live-api', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/data/ronda-libre-live-api')>()
  return { ...real, loadRondaLibre: (c: string) => loadRondaLibre(c), loadHcpConSesion: (c: string) => loadHcpConSesion(c) }
})
const notifyScoreEvent = vi.fn()
vi.mock('@/lib/push-notifications', () => ({
  notifyScoreEvent: (...a: unknown[]) => notifyScoreEvent(...a),
  getNotifPrefs: () => ({ spectator: true }),
}))

import { useRondaLibreLive, INTERVALO_EN_VIVO_S } from './useRondaLibreLive'
import { vistaPublica, vistaPublicaDeRondaLibre } from '@/lib/data/tournaments/vista-publica'
import { SIN_INDICE } from '@/lib/data/ronda-libre-live-api'

/** Ronda neto cuyo neto público no se pudo armar (`netoPublicoSinLeer`): la ruta la declara solo bruto. */
const VISTA_NETO_DEGRADADO = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'stroke_play' })
/** Ronda neto desde el 28-dic: la respuesta pública trae el neto completo. */
const VISTA_NETO_COMPLETA = vistaPublica({ visorConSesion: true, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'stroke_play' })
const VISTA_GROSS = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'gross', formatoJuego: 'stroke_play' })

const ok = (scoresAna: Record<string, number>, estado = 'en_curso', edadSegundos = 0): LoadRondaResult => ({
  status: 'ok',
  ronda: {
    id: 'r1', codigo: 'ABC', course_name: 'Los Leones', course_id: null, tees: 'azul', holes: 18, hoyo_inicio: 1,
    fecha: '2026-10-08', estado, modo_juego: 'gross', formato_juego: 'stroke_play',
    ronda_libre_jugadores: [{ id: 'j1', nombre: 'Ana', user_id: null, scores: scoresAna, handicap: 10, tees: null }],
  } as never,
  parMap: { 1: 4, 2: 4 }, siMap: { 1: 1, 2: 2 }, courseHcpMap: { j1: 10 }, courseHcpCompletoMap: { j1: 10 }, displayHcpMap: { j1: 10 },
  sinIndice: [], equipos: [], edadSegundos,
})

async function avanzar(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('useRondaLibreLive (polling, sin Realtime)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    loadRondaLibre.mockReset()
    loadHcpConSesion.mockReset()
    loadHcpConSesion.mockResolvedValue({ status: 'sin-sesion' })
    notifyScoreEvent.mockReset()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  })
  afterEach(() => { vi.useRealTimers() })

  it('el GWI se recalcula SÓLO cuando cambian los golpes (no en cada consulta)', async () => {
    const onRefresh = vi.fn()
    loadRondaLibre.mockResolvedValue(ok({ 1: 4 }))
    const { result } = renderHook(() => useRondaLibreLive('ABC', onRefresh))
    await avanzar(0)
    expect(result.current.ronda?.ronda_libre_jugadores[0].scores).toEqual({ 1: 4 })
    // Dos consultas más sin cambios: ni GWI ni notificaciones.
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(loadRondaLibre).toHaveBeenCalledTimes(3)
    expect(onRefresh).not.toHaveBeenCalled()
    // Llega un birdie: el espectador lo ve sin recargar, se recalcula el GWI y se notifica.
    loadRondaLibre.mockResolvedValue(ok({ 1: 4, 2: 3 }))
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(result.current.ronda?.ronda_libre_jugadores[0].scores).toEqual({ 1: 4, 2: 3 })
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(notifyScoreEvent).toHaveBeenCalledWith('Ana', 'birdie', 'Birdie en hoyo 2', '/ronda-libre/ABC')
  })

  it('la primera carga no notifica lo que ya pasó', async () => {
    loadRondaLibre.mockResolvedValue(ok({ 1: 2, 2: 3 }))
    renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(notifyScoreEvent).not.toHaveBeenCalled()
  })

  it('corte de red en la primera carga → pantalla de reintento (no "no encontrada"), y se recupera solo', async () => {
    loadRondaLibre.mockResolvedValue({ status: 'transient' })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(result.current.fetchError).toBe(true)
    expect(result.current.notFound).toBe(false)
    loadRondaLibre.mockResolvedValue(ok({ 1: 4 }))
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(result.current.fetchError).toBe(false)
    expect(result.current.ronda).not.toBeNull()
  })

  it('un corte con datos ya en pantalla los conserva', async () => {
    loadRondaLibre.mockResolvedValue(ok({ 1: 4 }))
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    loadRondaLibre.mockResolvedValue({ status: 'transient' })
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(result.current.fetchError).toBe(false)
    expect(result.current.ronda?.ronda_libre_jugadores[0].scores).toEqual({ 1: 4 })
  })

  it('ronda finalizada o inexistente: deja de consultar', async () => {
    loadRondaLibre.mockResolvedValue(ok({ 1: 4 }, 'finalizada'))
    renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    await avanzar(60_000)
    expect(loadRondaLibre).toHaveBeenCalledTimes(1)

    loadRondaLibre.mockReset()
    loadRondaLibre.mockResolvedValue({ status: 'not_found' })
    const { result } = renderHook(() => useRondaLibreLive('NOPE'))
    await avanzar(0)
    await avanzar(60_000)
    expect(result.current.notFound).toBe(true)
    expect(loadRondaLibre).toHaveBeenCalledTimes(1)
  })

  // Fable PR1 (2ª vuelta): fuera de la Timba los mapas son siempre los de /live (los mismos para todo visor). /hcp se
  // pide UNA vez y solo dice si hay sesión (`vistaVisor`); no pisa el CH ni `sinIndice`.
  it('fuera de la Timba, /hcp no pisa los mapas de /live: se pide una vez y la sesión solo decide vistaVisor', async () => {
    const conCuenta = () => {
      const r = ok({ 1: 4 }) as Extract<LoadRondaResult, { status: 'ok' }>
      return { ...r, ronda: { ...r.ronda, ronda_libre_jugadores: [{ ...r.ronda.ronda_libre_jugadores[0], user_id: 'u1', handicap: null }] } as never, courseHcpMap: { j1: 0 }, courseHcpCompletoMap: { j1: 0 }, displayHcpMap: { j1: 0 }, sinIndice: ['j1'], vista: VISTA_GROSS }
    }
    loadRondaLibre.mockResolvedValue(conCuenta())
    const anon = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(anon.result.current.sinIndice).toEqual(['j1'])
    expect(anon.result.current.courseHcpMap.j1).toBe(0)
    expect(anon.result.current.vistaVisor).not.toBeNull()
    anon.unmount()
    loadHcpConSesion.mockReset()
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 11 }, courseHcpCompletoMap: { j1: 11 }, displayHcpMap: { j1: 11 }, sinIndice: [] } })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(1)
    expect(result.current.vistaVisor).toBeNull()
    expect(result.current.courseHcpMap.j1).toBe(0)
    expect(result.current.sinIndice).toEqual(['j1'])
  })

  it('ronda NETO con el neto público degradado (soloBruto): anónimo y visor con sesión ven el mismo bruto; /hcp no se pide', async () => {
    const r0 = ok({ 1: 4 }) as Extract<LoadRondaResult, { status: 'ok' }>
    const neto = { ...r0, ronda: { ...r0.ronda, modo_juego: 'neto', ronda_libre_jugadores: [{ ...r0.ronda.ronda_libre_jugadores[0], handicap: null }] } as never, courseHcpMap: {}, courseHcpCompletoMap: {}, displayHcpMap: {}, sinIndice: [], vista: VISTA_NETO_DEGRADADO }
    loadRondaLibre.mockResolvedValue(neto)
    const anon = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    const vistaAnon = anon.result.current.vistaVisor
    expect(vistaAnon).toMatchObject({ soloBruto: true, modo: 'gross' })
    expect(anon.result.current.loading).toBe(false)
    anon.unmount()
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 11 }, courseHcpCompletoMap: { j1: 11 }, displayHcpMap: { j1: 12 }, sinIndice: [], handicapPorJugador: { j1: 10 }, handicapPorEquipo: {} } })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(result.current.vistaVisor).toEqual(vistaAnon)
    expect(result.current.loading).toBe(false)
    expect(result.current.ronda?.ronda_libre_jugadores[0].handicap).toBeNull()
    expect(result.current.courseHcpMap).toEqual({})
    expect(loadHcpConSesion).not.toHaveBeenCalled()
  })

  // Decisión de Juanjo (28-dic): la respuesta pública ya trae el neto completo (vista con sesión). El anónimo lo ve sin
  // esperar la ruta privada, con el HCP de cada uno; quien sigue en `sinIndice` no tiene índice («S/Ind», no «no se sabe»).
  it('ronda NETO con la respuesta pública nueva: el anónimo ve el neto y el HCP sin la ruta privada', async () => {
    const r0 = ok({ 1: 4 }) as Extract<LoadRondaResult, { status: 'ok' }>
    loadRondaLibre.mockResolvedValue({
      ...r0,
      ronda: { ...r0.ronda, modo_juego: 'neto', ronda_libre_jugadores: [
        { ...r0.ronda.ronda_libre_jugadores[0], user_id: 'u1', handicap: 8.5 },
        { id: 'j2', nombre: 'Bea', user_id: 'u2', scores: { 1: 5 }, handicap: null, tees: null },
      ] } as never,
      courseHcpMap: { j1: 9, j2: 0 }, courseHcpCompletoMap: { j1: 9, j2: 0 }, displayHcpMap: { j1: 9, j2: 0 }, sinIndice: ['j2'],
      vista: VISTA_NETO_COMPLETA,
    })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(result.current.vistaVisor).toMatchObject({ sinNeto: false, soloBruto: false })
    expect(result.current.loading).toBe(false)
    expect(result.current.ronda?.modo_juego).toBe('neto')
    expect(result.current.courseHcpMap).toEqual({ j1: 9, j2: 0 })
    expect(result.current.hcpAMostrar('j1')).toBe(9)
    expect(result.current.hcpAMostrar('j2')).toBe(SIN_INDICE)
  })

  it('ronda NETO y la privada falla: queda la vista pública (con neto); reintenta con backoff (10 s, 20 s…), no en cada poll', async () => {
    const r0 = ok({ 1: 4 }) as Extract<LoadRondaResult, { status: 'ok' }>
    loadRondaLibre.mockResolvedValue({ ...r0, ronda: { ...r0.ronda, modo_juego: 'neto' } as never, vista: VISTA_NETO_COMPLETA })
    loadHcpConSesion.mockResolvedValue({ status: 'error' })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(result.current.vistaVisor).toMatchObject({ sinNeto: false, soloBruto: false })
    expect(result.current.courseHcpMap.j1).toBe(10)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(1)
    await avanzar(10_000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(2) // 1er reintento a los 10 s
    await avanzar(10_000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(2) // el 2º espera 20 s, aunque hubo polls
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 11 }, courseHcpCompletoMap: { j1: 11 }, displayHcpMap: { j1: 11 }, sinIndice: [] } })
    await avanzar(10_000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(3)
    expect(result.current.vistaVisor).toBeNull()
  })

  // Fable #1031 (3ª vuelta): /hcp con la escala del HCP visible sin leer (columna HCP a 18). Solo la Timba usa los
  // mapas de /hcp: ahí se aplican YA y se relee con backoff hasta que la escala venga bien. Fuera de ella la columna HCP
  // es la de /live (que lee la escala por su cuenta) y /hcp no se relee.
  it('Timba con sesión y la escala del HCP sin leer: aplica el HCP al tiro y relee con backoff (10 s, 20 s…) hasta que llega', async () => {
    const r0 = ok({ 1: 4 }) as Extract<LoadRondaResult, { status: 'ok' }>
    const timba = { ...r0.ronda, modo_juego: 'neto', formato_juego: 'personalizado' }
    loadRondaLibre.mockResolvedValue({ ...r0, ronda: timba as never, vista: vistaPublicaDeRondaLibre(timba), courseHcpMap: {}, courseHcpCompletoMap: {}, displayHcpMap: {} })
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 7 }, courseHcpCompletoMap: { j1: 7 }, displayHcpMap: { j1: 14 }, sinIndice: [], escalaDelHcpSinLeer: true } })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(result.current.courseHcpMap.j1).toBe(7)
    expect(result.current.displayHcpMap.j1).toBe(14)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(1)
    await avanzar(10_000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(2) // 1ª relectura a los 10 s
    await avanzar(10_000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(2) // la 2ª espera 20 s
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 7 }, courseHcpCompletoMap: { j1: 7 }, displayHcpMap: { j1: 7 }, sinIndice: [], escalaDelHcpSinLeer: false } })
    await avanzar(10_000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(3)
    expect(result.current.displayHcpMap.j1).toBe(7) // la escala, leída
    await avanzar(240_000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(3) // con la escala bien no relee más
  })

  it('ronda NETO fuera de la Timba con /hcp de escala sin leer: la columna HCP es la de /live y /hcp no se relee', async () => {
    const r0 = ok({ 1: 4 }) as Extract<LoadRondaResult, { status: 'ok' }>
    loadRondaLibre.mockResolvedValue({ ...r0, ronda: { ...r0.ronda, modo_juego: 'neto' } as never, vista: VISTA_NETO_COMPLETA, displayHcpMap: { j1: 9 } })
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 7 }, courseHcpCompletoMap: { j1: 7 }, displayHcpMap: { j1: 14 }, sinIndice: [], escalaDelHcpSinLeer: true } })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(result.current.vistaVisor).toBeNull()
    expect(result.current.courseHcpMap.j1).toBe(10)
    expect(result.current.displayHcpMap.j1).toBe(9)
    await avanzar(240_000)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(1)
  })

  it('ronda NETO sin jugadores: no se queda cargando para siempre', async () => {
    const r0 = ok({}) as Extract<LoadRondaResult, { status: 'ok' }>
    loadRondaLibre.mockResolvedValue({ ...r0, ronda: { ...r0.ronda, modo_juego: 'neto', ronda_libre_jugadores: [] } as never, vista: VISTA_NETO_COMPLETA })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(result.current.loading).toBe(false)
    expect(loadHcpConSesion).toHaveBeenCalledTimes(1)
  })

  it('ronda NETO: el aviso de líder se calcula en NETO para todo visor; con el neto degradado no se da, ni con sesión', async () => {
    // Ana 5 golpes (CH 36: 2 golpes por hoyo), Bea 4 golpes (CH 0). En gross lidera Bea; en neto, Ana.
    const dos = (scoresBea: Record<string, number>, degradado: boolean) => {
      const r0 = ok({ 1: 5 }) as Extract<LoadRondaResult, { status: 'ok' }>
      const base = r0.ronda.ronda_libre_jugadores[0]
      const chs: Record<string, number> = degradado ? {} : { j1: 36, j2: 0 }
      return {
        ...r0,
        ronda: { ...r0.ronda, modo_juego: 'neto', ronda_libre_jugadores: [
          { ...base, id: 'j1', nombre: 'Ana', handicap: null, scores: { 1: 5 } },
          { ...base, id: 'j2', nombre: 'Bea', handicap: null, scores: scoresBea },
        ] } as never,
        courseHcpMap: chs, courseHcpCompletoMap: chs, displayHcpMap: chs, sinIndice: [],
        vista: degradado ? VISTA_NETO_DEGRADADO : VISTA_NETO_COMPLETA,
      }
    }
    // Neto degradado, con sesión: Bea pasa adelante en gross → NO se avisa de líder (el bruto no es el de la ronda).
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 36, j2: 0 }, courseHcpCompletoMap: { j1: 36, j2: 0 }, displayHcpMap: { j1: 36, j2: 0 }, sinIndice: [], handicapPorJugador: { j1: 36, j2: 0 } } })
    loadRondaLibre.mockResolvedValue(dos({}, true))
    const degradada = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    loadRondaLibre.mockResolvedValue(dos({ 1: 2 }, true))
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(notifyScoreEvent.mock.calls.filter(c => c[1] === 'leader_change')).toEqual([])
    degradada.unmount()
    notifyScoreEvent.mockReset()
    // Neto completo en la respuesta pública, SIN sesión: Ana neto −1 lidera aunque Bea haga par.
    loadHcpConSesion.mockResolvedValue({ status: 'sin-sesion' })
    loadRondaLibre.mockResolvedValue(dos({}, false))
    renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    loadRondaLibre.mockResolvedValue(dos({ 1: 4 }, false))
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(notifyScoreEvent.mock.calls.filter(c => c[1] === 'leader_change')).toEqual([])
    // Y si Bea hace birdie (neto −1 vs Ana −1 → Bea no supera), tampoco; con eagle (−2) sí, en neto.
    loadRondaLibre.mockResolvedValue(dos({ 1: 2 }, false))
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(notifyScoreEvent.mock.calls.filter(c => c[1] === 'leader_change').map(c => c[0])).toEqual(['Bea'])
  })

  it('ronda NETO: el que no tiene índice no toma el liderato; con índice 0 (scratch), sí', async () => {
    const r0 = ok({ 1: 5 }) as Extract<LoadRondaResult, { status: 'ok' }>
    const base = r0.ronda.ronda_libre_jugadores[0]
    const lideres = async (indiceDeBea: number | null, cuentaDeBea: string | null = null) => {
      notifyScoreEvent.mockReset()
      const dos = (scoresBea: Record<string, number>) => ({
        ...r0,
        ronda: { ...r0.ronda, modo_juego: 'neto', ronda_libre_jugadores: [
          { ...base, id: 'j1', nombre: 'Ana', user_id: null, handicap: 18, scores: { 1: 5 } },
          { ...base, id: 'j2', nombre: 'Bea', user_id: cuentaDeBea, handicap: indiceDeBea, scores: scoresBea },
        ] } as never,
        courseHcpMap: { j1: 18, j2: 0 }, courseHcpCompletoMap: {}, displayHcpMap: { j1: 18, j2: 0 },
        sinIndice: indiceDeBea == null ? ['j2'] : [], vista: cuentaDeBea ? VISTA_NETO_COMPLETA : undefined,
      })
      loadRondaLibre.mockResolvedValue(dos({}))
      const vista = renderHook(() => useRondaLibreLive('ABC'))
      await avanzar(0)
      loadRondaLibre.mockResolvedValue(dos({ 1: 2 }))
      await avanzar(INTERVALO_EN_VIVO_S * 1000)
      vista.unmount()
      return notifyScoreEvent.mock.calls.filter(c => c[1] === 'leader_change').map(c => c[0])
    }
    expect(await lideres(null)).toEqual([])
    expect(await lideres(0)).toEqual(['Bea'])
    // Con cuenta y sin índice en la tarjeta ni en el perfil, visto sin sesión: /live ya leyó el perfil de todos
    // (`indicesDePerfil`), así que su `sinIndice` es definitivo y tampoco lidera con su CH 0.
    loadHcpConSesion.mockResolvedValue({ status: 'sin-sesion' })
    expect(await lideres(null, 'u2')).toEqual([])
  })

  it('Timba libre: nunca avisa cambio de líder (no hay ranking por golpes ni neto)', async () => {
    const r0 = ok({ 1: 5 }) as Extract<LoadRondaResult, { status: 'ok' }>
    const base = r0.ronda.ronda_libre_jugadores[0]
    const dos = (scoresBea: Record<string, number>) => ({
      ...r0,
      ronda: { ...r0.ronda, formato_juego: 'personalizado', ronda_libre_jugadores: [
        { ...base, id: 'j1', nombre: 'Ana', scores: { 1: 5 } },
        { ...base, id: 'j2', nombre: 'Bea', scores: scoresBea },
      ] } as never,
    })
    loadRondaLibre.mockResolvedValue(dos({}))
    renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    loadRondaLibre.mockResolvedValue(dos({ 1: 3 }))
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(notifyScoreEvent.mock.calls.filter(c => c[1] === 'leader_change')).toEqual([])
  })

  it('ronda NETO: el PRIMER cambio de líder se avisa (el líder neto se siembra en la primera carga pública)', async () => {
    const r0 = ok({ 1: 5 }) as Extract<LoadRondaResult, { status: 'ok' }>
    const base = r0.ronda.ronda_libre_jugadores[0]
    const dos = (scoresBea: Record<string, number>) => ({
      ...r0,
      ronda: { ...r0.ronda, modo_juego: 'neto', ronda_libre_jugadores: [
        { ...base, id: 'j1', nombre: 'Ana', handicap: null, scores: { 1: 5 } },
        { ...base, id: 'j2', nombre: 'Bea', handicap: null, scores: scoresBea },
      ] } as never,
      courseHcpMap: { j1: 36, j2: 0 }, courseHcpCompletoMap: { j1: 36, j2: 0 }, displayHcpMap: { j1: 36, j2: 0 }, sinIndice: [], vista: VISTA_NETO_COMPLETA,
    })
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 36, j2: 0 }, courseHcpCompletoMap: { j1: 36, j2: 0 }, displayHcpMap: { j1: 36, j2: 0 }, sinIndice: [], handicapPorJugador: { j1: 36, j2: 0 } } })
    loadRondaLibre.mockResolvedValue(dos({}))
    renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0) // primera carga (Ana lidera en neto)
    // UN solo cambio: Bea hace eagle (neto −2) y pasa a Ana (neto −1).
    loadRondaLibre.mockResolvedValue(dos({ 1: 2 }))
    await avanzar(INTERVALO_EN_VIVO_S * 1000)
    expect(notifyScoreEvent.mock.calls.filter(c => c[1] === 'leader_change').map(c => c[0])).toEqual(['Bea'])
  })

  it('ronda GROSS: anónimo ve la vista pública sin neto (sin aviso de bruta); con sesión, todo', async () => {
    const r0 = ok({ 1: 4 }) as Extract<LoadRondaResult, { status: 'ok' }>
    loadRondaLibre.mockResolvedValue({ ...r0, vista: VISTA_GROSS })
    const anon = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(anon.result.current.vistaVisor).toMatchObject({ sinNeto: true, soloBruto: false })
    expect(anon.result.current.loading).toBe(false) // gross: no espera a la privada
    anon.unmount()
    loadHcpConSesion.mockResolvedValue({ status: 'ok', data: { courseHcpMap: { j1: 10 }, courseHcpCompletoMap: { j1: 10 }, displayHcpMap: { j1: 10 }, sinIndice: [] } })
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(result.current.vistaVisor).toBeNull()
    expect(loadHcpConSesion).toHaveBeenCalledTimes(2) // una por carga de página
  })

  it('"actualizado hace" cuenta lo que el dato estuvo en el CDN (header Age)', async () => {
    loadRondaLibre.mockResolvedValue(ok({ 1: 4 }, 'en_curso', 8))
    const { result } = renderHook(() => useRondaLibreLive('ABC'))
    await avanzar(0)
    expect(result.current.timeSinceUpdate).toBe('Actualizado hace 8s')
  })
})
