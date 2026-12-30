import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { ResultadoTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'

const loadTorneoEnVivo = vi.fn<(slug: string) => Promise<ResultadoTorneoEnVivo>>()
const loadTorneoNeto = vi.fn<(slug: string) => Promise<ResultadoTorneoEnVivo>>()
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({
  loadTorneoEnVivo: (s: string) => loadTorneoEnVivo(s),
  loadTorneoNeto: (s: string) => loadTorneoNeto(s),
}))

import { useTorneoEnVivo, INTERVALO_TORNEO_S, conservarNombres } from './use-live-scores'
import { vistaPublica } from '@/lib/data/tournaments/vista-publica'

const jugador = (id: string, name: string, gross: number) => ({
  id, name, handicap_index: 10, scores_per_hole: [], gross_total: gross, vs_par: 0, thru: 1, clave_empate: '0#0' as string | null,
})
const torneo = (players: ReturnType<typeof jugador>[]): TorneoEnVivo => ({
  tournament: { id: 't1', slug: 'copa', name: 'Copa', format: 'stroke_play', modo: 'gross', hole_count: 18, total_rounds: 1, par_total: 72, status: 'in_progress', live: true,
  date_start: null,
  date_end: null,
    modoReal: 'gross', caminoRondaLibre: false, publicaNetoCompleto: false,
    vista: vistaPublica({ visorConSesion: true, caminoRondaLibre: false, modoJuego: 'gross', formatoJuego: 'stroke_play' }) },
  players, teams: [], categories: [], groups: [],
})
const INICIAL = torneo([jugador('p1', 'Ana Pérez', 4)])

async function avanzar(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('useTorneoEnVivo (polling a la ruta cacheable, sin Realtime ni router.refresh)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    loadTorneoEnVivo.mockReset()
    loadTorneoNeto.mockReset()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  })
  afterEach(() => { vi.useRealTimers() })

  it('torneo en vivo: consulta cada intervalo y reemplaza el board, conservando el nombre del perfil del render inicial', async () => {
    // La ruta pública no trae el nombre del perfil: el motor cae al genérico.
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: torneo([jugador('p1', 'Jugador', 9)]), edadSegundos: 3 })
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(0)
    expect(loadTorneoEnVivo).not.toHaveBeenCalled() // la página recién llegó del servidor
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(loadTorneoEnVivo).toHaveBeenCalledTimes(1)
    expect(result.current.data.players[0]).toMatchObject({ name: 'Ana Pérez', gross_total: 9 })
  })

  it('nunca solapa: una consulta lenta (CDN/base) no dispara otra', async () => {
    let terminar: (r: ResultadoTorneoEnVivo) => void = () => {}
    loadTorneoEnVivo.mockImplementation(() => new Promise(r => { terminar = r }))
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    await avanzar(INTERVALO_TORNEO_S * 4000)
    act(() => { result.current.refresh() })
    expect(loadTorneoEnVivo).toHaveBeenCalledTimes(1)
    await act(async () => { terminar({ status: 'transient' }) })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(loadTorneoEnVivo).toHaveBeenCalledTimes(2)
  })

  it('un corte conserva el board que ya se mostraba', async () => {
    loadTorneoEnVivo.mockResolvedValue({ status: 'transient' })
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data).toBe(INICIAL)
  })

  it('torneo que no está en vivo: no consulta', async () => {
    renderHook(() => useTorneoEnVivo('copa', INICIAL, false))
    await avanzar(INTERVALO_TORNEO_S * 5000)
    expect(loadTorneoEnVivo).not.toHaveBeenCalled()
  })

  it('al volver a primer plano consulta enseguida', async () => {
    loadTorneoEnVivo.mockResolvedValue({ status: 'transient' })
    renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(5_000)
    act(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await avanzar(120_000)
    expect(loadTorneoEnVivo).not.toHaveBeenCalled()
    act(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await avanzar(0)
    expect(loadTorneoEnVivo).toHaveBeenCalledTimes(1)
  })

  it('countdown baja con el reloj', async () => {
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(0)
    await avanzar(5_000)
    expect(result.current.countdown).toBe(INTERVALO_TORNEO_S - 5)
  })

  it('torneo NETO: consulta la ruta pública /live, la misma con o sin sesión (nunca la privada /neto)', async () => {
    const neto: TorneoEnVivo = { ...torneo([jugador('p1', 'Jugador', 9)]), tournament: { ...INICIAL.tournament, modo: 'neto', modoReal: 'neto', caminoRondaLibre: true } }
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: neto, edadSegundos: 0 })
    const { result } = renderHook(() => useTorneoEnVivo('copa', neto, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(loadTorneoEnVivo).toHaveBeenCalledTimes(1)
    expect(loadTorneoNeto).not.toHaveBeenCalled()
    expect(result.current.data.tournament.modo).toBe('neto')
    // Sin estado de «sesión vencida»: la sesión no cambia lo que se ve.
    expect('sinSesion' in result.current).toBe(false)
  })

  it('/live que falla conserva el board que ya se mostraba y reintenta en la vuelta siguiente', async () => {
    loadTorneoEnVivo.mockResolvedValue({ status: 'transient' })
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data).toBe(INICIAL)
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: torneo([jugador('p1', 'Jugador', 9)]), edadSegundos: 0 })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(loadTorneoEnVivo).toHaveBeenCalledTimes(2)
    expect(result.current.data.players[0].gross_total).toBe(9)
    expect(loadTorneoNeto).not.toHaveBeenCalled()
  })

  it('una respuesta degradada (equiposNoDisponibles) después de una buena CONSERVA los equipos y no cuenta como actualización', async () => {
    const equipo = { id: 'e1', name: 'Los Leones', players: [], team_scores_per_hole: [4], team_total: 4, vs_par: 0, thru: 1 }
    const conEquipos: TorneoEnVivo = { ...torneo([jugador('p1', 'Jugador', 4)]), teams: [equipo] }
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: conEquipos, edadSegundos: 0 })
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.teams).toEqual([equipo])
    expect(result.current.equiposFallaDesde).toBeUndefined()
    const ultimaActualizacion = result.current.lastUpdate
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: { ...conEquipos, teams: [], equiposNoDisponibles: true }, edadSegundos: 0 })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.teams).toEqual([equipo])
    expect(result.current.lastUpdate).toBe(ultimaActualizacion)
    expect(typeof result.current.equiposFallaDesde).toBe('number')
    // Vuelve la buena: aviso fuera.
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: conEquipos, edadSegundos: 0 })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.equiposFallaDesde).toBeUndefined()
  })

  it('una degradada conserva también el pie de la última tabla buena (#813), aunque todos los equipos estén al pie', async () => {
    const pie = [{ name: 'Ana / Bea', status: 'withdrawn' as const, reason: null }]
    const todoAlPie: TorneoEnVivo = { ...torneo([jugador('p1', 'Jugador', 4)]), teams: [], fuera: pie }
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: todoAlPie, edadSegundos: 0 })
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.fuera).toEqual(pie)
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: { ...todoAlPie, fuera: undefined, equiposNoDisponibles: true }, edadSegundos: 0 })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.fuera).toEqual(pie)
    expect(result.current.data.teams).toEqual([])
    expect(typeof result.current.equiposFallaDesde).toBe('number')
  })

  it('una buena con teams: [] reemplaza a la tabla anterior: una degradada después NO resucita la tabla vieja', async () => {
    const equipo = { id: 'e1', name: 'Los Leones', players: [], team_scores_per_hole: [4], team_total: 4, vs_par: 0, thru: 1 }
    const base = torneo([jugador('p1', 'Jugador', 4)])
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: { ...base, teams: [equipo] }, edadSegundos: 0 })
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: { ...base, teams: [] }, edadSegundos: 0 })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: { ...base, teams: [], equiposNoDisponibles: true }, edadSegundos: 0 })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.teams).toEqual([])
    expect(result.current.equiposFallaDesde).toBeNull()
  })

  it('degradada sin ninguna tabla buena antes: equiposFallaDesde = null (aviso de "no pudimos cargar")', async () => {
    loadTorneoEnVivo.mockResolvedValue({ status: 'ok', data: { ...torneo([]), equiposNoDisponibles: true }, edadSegundos: 0 })
    const { result } = renderHook(() => useTorneoEnVivo('copa', INICIAL, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.equiposFallaDesde).toBeNull()
    expect(result.current.data.teams).toEqual([])
  })

  it('un armado MÁS VIEJO que el que se ve (CDN) se descarta; uno más nuevo se aplica (Fable LB-I, punto 4)', async () => {
    const inicial = { ...torneo([jugador('p1', 'Ana Pérez', 4)]), armadoEn: 5_000 }
    const viejo = { ...torneo([jugador('p1', 'Ana Pérez', 99)]), armadoEn: 4_000 }
    const nuevo = { ...torneo([jugador('p1', 'Ana Pérez', 7)]), armadoEn: 6_000 }
    loadTorneoEnVivo.mockResolvedValueOnce({ status: 'ok', data: viejo, edadSegundos: 30 })
    const { result } = renderHook(() => useTorneoEnVivo('copa', inicial, true))
    const antes = result.current.lastUpdate
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.players[0].gross_total).toBe(4) // el del servidor, no el del CDN viejo
    expect(result.current.lastUpdate).toBe(antes)
    loadTorneoEnVivo.mockResolvedValueOnce({ status: 'ok', data: nuevo, edadSegundos: 0 })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.players[0].gross_total).toBe(7)
    // Monótono: tras aplicar el de 6000, uno de 5500 (posterior al inicial) tampoco se aplica.
    loadTorneoEnVivo.mockResolvedValueOnce({ status: 'ok', data: { ...viejo, armadoEn: 5_500 }, edadSegundos: 0 })
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.players[0].gross_total).toBe(7)
  })

  it('una respuesta sin armadoEn (de antes del campo) se aplica: nada deja de actualizarse', async () => {
    const inicial = { ...torneo([jugador('p1', 'Ana Pérez', 4)]), armadoEn: 5_000 }
    loadTorneoEnVivo.mockResolvedValueOnce({ status: 'ok', data: torneo([jugador('p1', 'Ana Pérez', 8)]), edadSegundos: 0 })
    const { result } = renderHook(() => useTorneoEnVivo('copa', inicial, true))
    await avanzar(INTERVALO_TORNEO_S * 1000)
    expect(result.current.data.players[0].gross_total).toBe(8)
  })

  it('conservarNombres: sólo pisa por id, un jugador nuevo queda con lo que trae la ruta', () => {
    const r = conservarNombres(torneo([jugador('p1', 'Jugador', 4), jugador('p2', 'Invitado X', 5)]), new Map([['p1', 'Ana Pérez']]))
    expect(r.players.map(p => p.name)).toEqual(['Ana Pérez', 'Invitado X'])
  })
})
