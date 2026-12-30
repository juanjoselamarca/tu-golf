import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureError = vi.hoisted(() => vi.fn())
const leerGeneroDelPerfil = vi.hoisted(() => vi.fn())
const fichaDelJugador = vi.hoisted(() => vi.fn())
const resolverHoyosDeLaRonda = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
vi.mock('@/lib/data/perfil', () => ({ leerGeneroDelPerfil }))
vi.mock('@/lib/data/courses', () => ({ fichaDelJugador }))
vi.mock('@/lib/data/course-holes', () => ({ resolverHoyosDeLaRonda }))

import { fichaDeLaTarjeta, generoYFichaDeLaTarjeta, hoyosDeLaFichaParaLaRonda, PLAZO_FICHA_DEL_JUGADOR_MS } from './ficha-de-la-tarjeta'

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
    expect(fichaDelJugador).toHaveBeenCalledWith(expect.anything(), 'c-d', 'M', 'rojo', { senal: expect.any(AbortSignal), lanzarSiFalla: true })
    expect(resolverHoyosDeLaRonda).toHaveBeenCalledWith(expect.anything(), 'c-v', null, { lanzarSiFalla: true })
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
    resolverHoyosDeLaRonda.mockResolvedValue({ hoyos: CATALOGO.map(h => (h.numero === 14 ? { ...h, stroke_index: null } : h)), loopsResueltos: 0 })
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
      // La lectura colgada recibe el cliente con la señal: al vencer el plazo, su consulta se ABORTA (no sigue viva).
      let senal: AbortSignal | undefined
      const colgada = { abortSignal: (s: AbortSignal) => { senal = s; return new Promise(() => {}) } }
      const cliente = { from: () => ({ select: () => colgada }), rpc: () => null }
      leerGeneroDelPerfil.mockImplementation((sb: typeof cliente) => sb.from().select())
      const pendiente = fichaDeLaTarjeta(cliente as never, entrada)
      await vi.advanceTimersByTimeAsync(PLAZO_FICHA_DEL_JUGADOR_MS + 1)
      expect(await pendiente).toBeNull()
      expect(senal?.aborted).toBe(true)
      // Un solo reporte por el plazo vencido.
      expect(captureError).toHaveBeenCalledTimes(1)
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

describe('generoYFichaDeLaTarjeta (#1236): el género leído sobrevive a una ficha que no se pudo leer', () => {
  it('ficha encontrada: su género y su ficha', async () => {
    leerGeneroDelPerfil.mockResolvedValue('F')
    const r = await generoYFichaDeLaTarjeta({} as never, entrada)
    expect(r.genero).toBe('F')
    expect(r.ficha?.courseId).toBe('c-v')
    expect(r.fichaFallo).toBeUndefined()
  })
  it('su carta no tiene el tee: su género, sin ficha y sin falla (el guardado concluye «sin rating»)', async () => {
    leerGeneroDelPerfil.mockResolvedValue('F')
    fichaDelJugador.mockResolvedValue(null)
    expect(await generoYFichaDeLaTarjeta({} as never, entrada)).toEqual({ genero: 'F', ficha: null })
  })
  it('la lectura de su ficha falla: su género con fichaFallo (el guardado no concluye nada)', async () => {
    leerGeneroDelPerfil.mockResolvedValue('Damas')
    resolverHoyosDeLaRonda.mockRejectedValue(new Error('red'))
    expect(await generoYFichaDeLaTarjeta({} as never, entrada)).toEqual({ genero: 'F', ficha: null, fichaFallo: true })
  })
  it('sin género en el perfil: nada', async () => {
    leerGeneroDelPerfil.mockResolvedValue(null)
    expect(await generoYFichaDeLaTarjeta({} as never, entrada)).toEqual({ genero: null, ficha: null })
  })
  it('el perfil no se pudo leer: generoFallo (desconocido, no «sin género»)', async () => {
    leerGeneroDelPerfil.mockRejectedValue(new Error('red'))
    expect(await generoYFichaDeLaTarjeta({} as never, entrada)).toEqual({ genero: null, ficha: null, generoFallo: true })
    expect(leerGeneroDelPerfil).toHaveBeenCalledWith(expect.anything(), 'u1', expect.objectContaining({ lanzarSiFalla: true }))
  })
  it('la búsqueda de su ficha lanza (lectura fallida): fichaFallo', async () => {
    leerGeneroDelPerfil.mockResolvedValue('F')
    fichaDelJugador.mockRejectedValue(new Error('red'))
    expect(await generoYFichaDeLaTarjeta({} as never, entrada)).toEqual({ genero: 'F', ficha: null, fichaFallo: true })
  })
})

describe('hoyosDeLaFichaParaLaRonda (#1055, sobre catalogoPorHoyo)', () => {
  const catalogo = [
    { numero: 1, par: 4, stroke_index: 7 }, { numero: 2, par: 5, stroke_index: 1 }, { numero: 3, par: 3, stroke_index: 9 },
  ]
  it('par y SI de cada hoyo de la ronda en la ficha', () => {
    expect(hoyosDeLaFichaParaLaRonda(catalogo, [2, 3])).toEqual([{ numero: 2, par: 5, stroke_index: 1 }, { numero: 3, par: 3, stroke_index: 9 }])
  })
  it('si falta un hoyo, su par o su SI, o el catálogo es ambiguo: null (nunca dos cartas mezcladas)', () => {
    expect(hoyosDeLaFichaParaLaRonda(catalogo, [3, 4])).toBeNull()
    expect(hoyosDeLaFichaParaLaRonda([{ numero: 1, par: 4, stroke_index: null }], [1])).toBeNull()
    expect(hoyosDeLaFichaParaLaRonda([{ numero: 1, par: null, stroke_index: 3 }], [1])).toBeNull()
    expect(hoyosDeLaFichaParaLaRonda([...catalogo, { numero: 1, par: 4, stroke_index: 2 }], [1])).toBeNull()
  })
})
