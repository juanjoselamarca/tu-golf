// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({ rpc: vi.fn() }) }))

const tarjetas = [{
  grupoId: 'g1', nombre: 'Match 1', teeTime: '2026-12-10T11:00:00.000Z', rondaId: 'r1', codigo: 'C1', cerrada: false,
  jugadores: ['Ana Pérez', 'Bea Ross'], esDemo: false, cuentas: [], cuentasDeLaSalida: [], formatoJuego: 'match_play',
  adminMode: true, anotador: null,
}]
let lecturaGrupos: { estado: 'cargando' } | { estado: 'error' } | { estado: 'listo'; porGrupos: boolean; tarjetas: typeof tarjetas; userId: string | null }
const refrescar = vi.fn()
const reintentarGrupos = vi.fn()
vi.mock('../../scoring/hooks/useTarjetasDeGrupo', () => ({
  useTarjetasDeGrupo: () => ({ lectura: lecturaGrupos, reintentar: reintentarGrupos, refrescar, aplicarAnotador: vi.fn() }),
}))
vi.mock('../../scoring/hooks/useCambiarAnotador', () => ({ useCambiarAnotador: () => ({ tarjeta: null }) }))
const recargarTardios = vi.fn(async () => {})
vi.mock('./useGolpesTardios', () => ({
  useGolpesTardios: () => ({ envios: [], cargando: false, error: null, resolviendo: null, recargar: recargarTardios, resolver: vi.fn() }),
}))

const pedirActividad = vi.fn()
vi.mock('@/lib/data/tournaments/actividad-de-salidas', () => ({ pedirActividadDeSalidas: (s: string) => pedirActividad(s) }))
const loadLive = vi.fn()
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({
  loadTorneoNeto: (s: string) => loadLive(s),
  // El /live público de un torneo que esconde el hándicap no trae la copa: la torre no lo usa.
  loadTorneoEnVivo: () => { throw new Error('la torre lee /neto, no /live') },
}))

import { ANTIGUEDAD_MAXIMA_DE_LA_TORRE_MS, useTorreDeControl } from './useTorreDeControl'

const ACTIVIDAD = { ahora: '2026-12-10T12:00:00.000Z', tarjetas: [{ grupoId: 'g1', hoyosJugados: 4, totalHoyos: 9, ultimaAnotacion: '2026-12-10T11:58:00.000Z', equipoIds: [] }] }

const LIVE = { copa: null, teams: [] }

beforeEach(() => {
  lecturaGrupos = { estado: 'listo', porGrupos: true, tarjetas, userId: 'org' }
  pedirActividad.mockReset().mockResolvedValue({ estado: 'ok', actividad: ACTIVIDAD })
  loadLive.mockReset().mockResolvedValue({ status: 'ok', data: LIVE, edadSegundos: 0 })
  refrescar.mockReset()
  reintentarGrupos.mockReset()
})
afterEach(() => { vi.useRealTimers() })

const listo = (l: ReturnType<typeof useTorreDeControl>['lectura']) => {
  if (l.estado !== 'listo') throw new Error(`no listo: ${l.estado}`)
  return l
}

describe('useTorreDeControl', () => {
  it('inactivo no pide nada', async () => {
    renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: false }))
    await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    expect(pedirActividad).not.toHaveBeenCalled()
  })

  it('cargando → listo con las salidas, aunque /live falle (cada tarjeta con sus jugadores)', async () => {
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    expect(result.current.lectura.estado).toBe('cargando')
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    const l = result.current.lectura
    if (l.estado !== 'listo') throw new Error('no listo')
    expect(l.salidas).toHaveLength(1)
    expect(l.salidas[0].estado).toEqual({ tipo: 'en_curso', tras: 4 })
    expect(Object.values(l.salidas[0].detalle).map((d) => d.jugadores.map((j) => j.nombre))).toEqual([['Ana Pérez', 'Bea Ross']])
    expect(pedirActividad).toHaveBeenCalledWith('lb')
    expect(loadLive).toHaveBeenCalledWith('lb')
  })

  it('la primera lectura de la actividad falla: error; «Reintentar» vuelve a pedir y queda listo', async () => {
    pedirActividad.mockResolvedValueOnce({ estado: 'error' })
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('error'))
    act(() => { void result.current.reintentar() })
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    expect(pedirActividad).toHaveBeenCalledTimes(2)
  })

  it('un fallo después de una lectura buena conserva la lista pero la marca desactualizada; la siguiente buena lo quita', async () => {
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    // 12:00 UTC del 10-dic = 09:00 en Chile (verano, UTC-3).
    expect(listo(result.current.lectura)).toMatchObject({ desactualizado: false, horaDeLosDatos: '09:00' })
    pedirActividad.mockResolvedValueOnce({ estado: 'error' })
    await act(async () => { result.current.reintentar() })
    await waitFor(() => expect(pedirActividad).toHaveBeenCalledTimes(2))
    expect(listo(result.current.lectura)).toMatchObject({ desactualizado: true, soloFaltanResultados: false, horaDeLosDatos: '09:00' })
    expect(listo(result.current.lectura).salidas).toHaveLength(1)
    expect(refrescar).toHaveBeenCalled()
    expect(recargarTardios).toHaveBeenCalled()
    // «Reintentar» con lista vieja: el aviso sigue hasta que llega una buena.
    await act(async () => { result.current.reintentar() })
    await waitFor(() => expect(pedirActividad).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(listo(result.current.lectura).desactualizado).toBe(false))
  })

  it('sin error, pero la última lectura buena tiene más de 90 s: desactualizado', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(Date.parse('2026-12-10T12:00:05.000Z'))
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    expect(listo(result.current.lectura).desactualizado).toBe(false)
    act(() => { vi.advanceTimersByTime(ANTIGUEDAD_MAXIMA_DE_LA_TORRE_MS - 15_000) })
    expect(listo(result.current.lectura).desactualizado).toBe(false)
    act(() => { vi.advanceTimersByTime(30_000) })
    expect(listo(result.current.lectura).desactualizado).toBe(true)
  })

  it('match play: la actividad llega pero /live nunca respondió → desactualizado (sin /live las alertas no se afirman)', async () => {
    loadLive.mockResolvedValue({ status: 'transient' })
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    expect(listo(result.current.lectura)).toMatchObject({ desactualizado: true, soloFaltanResultados: true })
  })

  it('match play: /live deja de responder después de una lectura buena → desactualizado; vuelve → se quita', async () => {
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    expect(listo(result.current.lectura).desactualizado).toBe(false)
    loadLive.mockResolvedValueOnce({ status: 'error' })
    await act(async () => { await result.current.reintentar() })
    expect(listo(result.current.lectura).desactualizado).toBe(true)
    await act(async () => { await result.current.reintentar() })
    expect(listo(result.current.lectura).desactualizado).toBe(false)
  })

  it('formato que no usa /live (stroke play): /live caído no enciende el aviso', async () => {
    lecturaGrupos = { estado: 'listo', porGrupos: true, tarjetas: [{ ...tarjetas[0], formatoJuego: 'stroke_play' }], userId: 'org' }
    loadLive.mockResolvedValue({ status: 'transient' })
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    expect(listo(result.current.lectura).desactualizado).toBe(false)
  })

  it('al volver de la pantalla bloqueada no parpadea «Sin conexión» mientras llega la lectura; si demora de más, sí avisa', async () => {
    let visibilidad: DocumentVisibilityState = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibilidad })
    const cambiarVisibilidad = (v: DocumentVisibilityState) => { visibilidad = v; document.dispatchEvent(new Event('visibilitychange')) }
    try {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
      vi.setSystemTime(Date.parse('2026-12-10T12:00:05.000Z'))
      const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
      await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
      expect(listo(result.current.lectura).desactualizado).toBe(false)
      act(() => cambiarVisibilidad('hidden'))
      act(() => { vi.advanceTimersByTime(5 * 60_000) })
      let responder: (v: unknown) => void = () => {}
      pedirActividad.mockImplementationOnce(() => new Promise((r) => { responder = r }))
      // Vuelve: el reloj de antigüedad dispara ANTES que la lectura que lanza `visibilitychange`.
      visibilidad = 'visible'
      act(() => { vi.advanceTimersByTime(15_000) })
      expect(listo(result.current.lectura).desactualizado).toBe(false)
      act(() => cambiarVisibilidad('visible'))
      act(() => { vi.advanceTimersByTime(15_000) })
      expect(listo(result.current.lectura).desactualizado).toBe(false)
      // La lectura no llega en el plazo: el aviso aparece.
      act(() => { vi.advanceTimersByTime(ANTIGUEDAD_MAXIMA_DE_LA_TORRE_MS) })
      expect(listo(result.current.lectura).desactualizado).toBe(true)
      await act(async () => { responder({ estado: 'ok', actividad: ACTIVIDAD }); await new Promise((r) => setTimeout(r, 10)) })
      expect(listo(result.current.lectura).desactualizado).toBe(false)
    } finally {
      delete (document as unknown as Record<string, unknown>).visibilityState
    }
  })

  it('al volver de la pantalla bloqueada la lectura falla: el aviso aparece', async () => {
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    pedirActividad.mockResolvedValueOnce({ estado: 'error' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(listo(result.current.lectura).desactualizado).toBe(true))
  })

  it('sin /live todavía, un match play en alerta no se marca (pudo decidirse 4&3)', async () => {
    loadLive.mockResolvedValue({ status: 'transient' })
    pedirActividad.mockResolvedValue({ estado: 'ok', actividad: { ...ACTIVIDAD, tarjetas: [{ ...ACTIVIDAD.tarjetas[0], ultimaAnotacion: '2026-12-10T11:30:00.000Z' }] } })
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    expect(listo(result.current.lectura).salidas[0].estado).toEqual({ tipo: 'en_curso', tras: 4 })
  })

  it('«Reintentar» marca `reintentando` mientras dura la lectura', async () => {
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('listo'))
    expect(result.current.reintentando).toBe(false)
    let responder: (v: unknown) => void = () => {}
    pedirActividad.mockImplementationOnce(() => new Promise((r) => { responder = r }))
    act(() => { void result.current.reintentar() })
    expect(result.current.reintentando).toBe(true)
    await act(async () => { responder({ estado: 'ok', actividad: ACTIVIDAD }); await new Promise((r) => setTimeout(r, 10)) })
    expect(result.current.reintentando).toBe(false)
  })

  it('las tarjetas no cargan: error, y «Reintentar» las relee', async () => {
    lecturaGrupos = { estado: 'error' }
    const { result } = renderHook(() => useTorreDeControl({ slug: 'lb', tournamentId: 't1', activo: true }))
    await waitFor(() => expect(result.current.lectura.estado).toBe('error'))
    act(() => { void result.current.reintentar() })
    expect(reintentarGrupos).toHaveBeenCalled()
  })
})
