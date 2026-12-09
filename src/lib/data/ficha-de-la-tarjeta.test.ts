import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureError = vi.hoisted(() => vi.fn())
const leerGeneroDelPerfil = vi.hoisted(() => vi.fn())
const fichaDelJugador = vi.hoisted(() => vi.fn())
const resolverHoyosDeLaRonda = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
vi.mock('@/lib/data/perfil', () => ({ leerGeneroDelPerfil }))
vi.mock('@/lib/data/courses', () => ({ fichaDelJugador }))
vi.mock('@/lib/data/course-holes', () => ({ resolverHoyosDeLaRonda }))

import { fichaDeLaTarjeta, PLAZO_FICHA_DEL_JUGADOR_MS } from './ficha-de-la-tarjeta'

const V = { id: 'c-v', nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (VARONES)', par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 7 }
const TEE = { nombre: 'rojo', rating: 70.1, slope: 124, front_course_rating: null, front_slope_rating: null, back_course_rating: null, back_slope_rating: null }
const HOYOS = Array.from({ length: 18 }, (_, i) => i + 1)
const CATALOGO = HOYOS.map((n) => ({ numero: n, par: n === 2 ? 5 : 4, stroke_index: n, recorrido: null }))
const entrada = { ronda: { id: 'r1', course_id: 'c-d', course_name: 'Sur - Norte', recorridos: null }, userId: 'u1', tee: 'rojo', hoyos: HOYOS }

beforeEach(() => {
  vi.clearAllMocks()
  leerGeneroDelPerfil.mockResolvedValue('M')
  fichaDelJugador.mockResolvedValue({ ficha: V, tee: TEE })
  resolverHoyosDeLaRonda.mockResolvedValue({ hoyos: CATALOGO, loopsResueltos: 0 })
})

describe('fichaDeLaTarjeta (#1055)', () => {
  it('con la ficha del género del jugador: su id, sus ratings, su par y su SI', async () => {
    const r = await fichaDeLaTarjeta({} as never, entrada)
    expect(fichaDelJugador).toHaveBeenCalledWith({}, 'c-d', 'M', 'rojo')
    expect(resolverHoyosDeLaRonda).toHaveBeenCalledWith({}, 'c-v', null, { lanzarSiFalla: true })
    expect(r).toMatchObject({ courseId: 'c-v', courseName: 'Sur - Norte', ratings: { cr: 70.1, slope: 124, nineHole: null } })
    expect(r?.parMap[2]).toBe(5)
    expect(r?.hoyos).toHaveLength(18)
  })

  it('sin género en el perfil no busca otra ficha', async () => {
    leerGeneroDelPerfil.mockResolvedValue(null)
    expect(await fichaDeLaTarjeta({} as never, entrada)).toBeNull()
    expect(fichaDelJugador).not.toHaveBeenCalled()
  })

  it('si la ficha del jugador no tiene par y SI de todos los hoyos, se queda la de la ronda', async () => {
    resolverHoyosDeLaRonda.mockResolvedValue({ hoyos: CATALOGO.slice(0, 9), loopsResueltos: 0 })
    expect(await fichaDeLaTarjeta({} as never, entrada)).toBeNull()
  })

  it('si una lectura falla, lo reporta y se queda la de la ronda', async () => {
    resolverHoyosDeLaRonda.mockRejectedValue(new Error('red'))
    expect(await fichaDeLaTarjeta({} as never, entrada)).toBeNull()
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'historial.ficha-del-jugador' }))
  })

  it('P2-1: una lectura colgada no frena el guardado: al vencer el plazo, null y se reporta', async () => {
    vi.useFakeTimers()
    try {
      leerGeneroDelPerfil.mockReturnValue(new Promise(() => {}))
      const pendiente = fichaDeLaTarjeta({} as never, entrada)
      await vi.advanceTimersByTimeAsync(PLAZO_FICHA_DEL_JUGADOR_MS + 1)
      expect(await pendiente).toBeNull()
      expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ name: 'TiempoAgotadoError' }), expect.objectContaining({ context: 'historial.ficha-del-jugador' }))
    } finally {
      vi.useRealTimers()
    }
  })

  it('sin cancha en la ronda no lee nada', async () => {
    expect(await fichaDeLaTarjeta({} as never, { ...entrada, ronda: { ...entrada.ronda, course_id: null } })).toBeNull()
    expect(leerGeneroDelPerfil).not.toHaveBeenCalled()
  })
})
