import { describe, it, expect, vi, afterEach } from 'vitest'
import { loadRondaLibre } from './ronda-libre-live-api'

const PAYLOAD = {
  ronda: { id: 'r1', ronda_libre_jugadores: [] },
  parMap: {}, siMap: {}, courseHcpMap: {}, courseHcpCompletoMap: {}, displayHcpMap: {}, sinIndice: [], equipos: [],
}

function mockFetch(impl: () => Promise<Response>) {
  const f = vi.fn(impl)
  vi.stubGlobal('fetch', f)
  return f
}

afterEach(() => { vi.unstubAllGlobals() })

/**
 * Headers 200 al tiro y un cuerpo que NUNCA termina (4G degradado): `text()`/`json()`
 * quedan pendientes para siempre. (Objeto a mano: el `Response` de jsdom no acepta
 * un ReadableStream y lanzaría en el constructor, sin probar nada.)
 */
function respuestaConCuerpoColgado(): Response {
  const nunca = () => new Promise<never>(() => {})
  return { ok: true, status: 200, headers: new Headers(), text: nunca, json: nunca } as unknown as Response
}

describe('loadRondaLibre (navegador → /api/ronda-libre/[codigo]/live)', () => {
  it('pide la ruta cacheable SIN cookies (el CDN puede colapsar a todos los espectadores)', async () => {
    const f = mockFetch(async () => new Response(JSON.stringify(PAYLOAD), { status: 200 }))
    const r = await loadRondaLibre('ABC 1')
    expect(f).toHaveBeenCalledWith('/api/ronda-libre/ABC%201/live', expect.objectContaining({ credentials: 'omit', signal: expect.any(AbortSignal) }))
    expect((f.mock.calls[0] as unknown[])[1]).not.toHaveProperty('cache') // nunca no-store: Pragma: no-cache saltaría el CDN
    expect(r).toEqual({ status: 'ok', ...PAYLOAD, edadSegundos: 0 })
  })

  it('edadSegundos = header Age del CDN (antigüedad real, sin depender del reloj del teléfono)', async () => {
    mockFetch(async () => new Response(JSON.stringify(PAYLOAD), { status: 200, headers: { age: '7' } }))
    const r = await loadRondaLibre('X')
    expect(r.status === 'ok' && r.edadSegundos).toBe(7)
  })

  it('una respuesta colgada se corta a los 8 s (conTimeout) y aborta la conexión → transient', async () => {
    vi.useFakeTimers()
    let señal: AbortSignal | undefined
    mockFetch(((_u: unknown, init?: RequestInit) => { señal = init?.signal ?? undefined; return new Promise<Response>(() => {}) }) as never)
    const p = loadRondaLibre('X')
    await vi.advanceTimersByTimeAsync(8_000)
    expect(await p).toEqual({ status: 'transient' })
    expect(señal?.aborted).toBe(true)
    vi.useRealTimers()
  })

  it('headers al tiro pero el CUERPO nunca termina (4G degradado): a los 8 s → transient y la conexión abortada', async () => {
    vi.useFakeTimers()
    let señal: AbortSignal | undefined
    mockFetch(((_u: unknown, init?: RequestInit) => {
      señal = init?.signal ?? undefined
      return Promise.resolve(respuestaConCuerpoColgado())
    }) as never)
    const p = loadRondaLibre('X')
    await vi.advanceTimersByTimeAsync(8_000)
    expect(await p).toEqual({ status: 'transient' })
    expect(señal?.aborted).toBe(true)
    vi.useRealTimers()
  })

  it('/hcp: el cuerpo colgado también se corta (→ error, que reintenta con backoff)', async () => {
    vi.useFakeTimers()
    const { loadHcpConSesion } = await import('./ronda-libre-live-api')
    let señal: AbortSignal | undefined
    mockFetch(((_u: unknown, init?: RequestInit) => {
      señal = init?.signal ?? undefined
      return Promise.resolve(respuestaConCuerpoColgado())
    }) as never)
    const p = loadHcpConSesion('X')
    await vi.advanceTimersByTimeAsync(8_000)
    expect(await p).toEqual({ status: 'error' })
    expect(señal?.aborted).toBe(true)
    vi.useRealTimers()
  })

  it('2xx con cuerpo que no es JSON → error (no transient)', async () => {
    mockFetch(async () => new Response('<html>oops</html>', { status: 200 }))
    expect((await loadRondaLibre('X')).status).toBe('error')
  })

  it('respuesta de un deploy anterior (sin courseHcpCompletoMap, aún en el CDN): el completo = el que puntúa', async () => {
    const { courseHcpCompletoMap: _sin, ...viejo } = { ...PAYLOAD, courseHcpMap: { a: 10 } }
    mockFetch(async () => new Response(JSON.stringify(viejo), { status: 200 }))
    const r = await loadRondaLibre('X')
    expect(r.status === 'ok' && r.courseHcpCompletoMap).toEqual({ a: 10 })
  })

  it('404 → not_found', async () => {
    mockFetch(async () => new Response('{}', { status: 404 }))
    expect((await loadRondaLibre('X')).status).toBe('not_found')
  })

  it('503 o red caída → transient (la UI conserva lo que ya mostraba)', async () => {
    mockFetch(async () => new Response('{}', { status: 503 }))
    expect((await loadRondaLibre('X')).status).toBe('transient')
    mockFetch(async () => { throw new TypeError('Failed to fetch') })
    expect((await loadRondaLibre('X')).status).toBe('transient')
  })

  it('respuesta con forma inesperada → error', async () => {
    mockFetch(async () => new Response(JSON.stringify({ ronda: null }), { status: 200 }))
    expect((await loadRondaLibre('X')).status).toBe('error')
  })
})

describe('aplicarHcpConSesion', () => {
  it('lo de la ruta privada manda para los ids que resolvió; el resto queda público', async () => {
    const { aplicarHcpConSesion } = await import('./ronda-libre-live-api')
    const publico = { courseHcpMap: { a: 0, b: 12 }, courseHcpCompletoMap: { a: 0, b: 12 }, displayHcpMap: { a: 0, b: 12 }, sinIndice: ['a', 'c'] }
    expect(aplicarHcpConSesion(publico, null)).toBe(publico)
    const r = aplicarHcpConSesion(publico, { courseHcpMap: { a: 10 }, courseHcpCompletoMap: { a: 10 }, displayHcpMap: { a: 10 }, sinIndice: [] })
    expect(r).toEqual({ courseHcpMap: { a: 10, b: 12 }, courseHcpCompletoMap: { a: 10, b: 12 }, displayHcpMap: { a: 10, b: 12 }, sinIndice: ['c'] })
  })
  // P2 de #1031: `/hcp` sin la escala del HCP visible trae la columna a 18; no pisa la pública (bien escalada).
  it('con escalaDelHcpSinLeer, la columna HCP es todo o nada (nunca 9 y 18 mezclados); lo que puntúa sí manda', async () => {
    const { aplicarHcpConSesion } = await import('./ronda-libre-live-api')
    // Copa gross de 9: el invitado b viaja a 9 (6); a tiene cuenta y va en el sinIndice público. /hcp los trae a 18.
    const publico = { courseHcpMap: { a: 0, b: 3 }, courseHcpCompletoMap: { a: 0, b: 6 }, displayHcpMap: { a: 0, b: 6 }, sinIndice: ['a'] }
    const r = aplicarHcpConSesion(publico, {
      courseHcpMap: { a: 5, b: 3 }, courseHcpCompletoMap: { a: 10, b: 6 }, displayHcpMap: { a: 10, b: 12 }, sinIndice: [],
      escalaDelHcpSinLeer: true,
    })
    // La pública no cubre a a: va entera la de /hcp (las dos a 18), no { a: 10, b: 6 }.
    expect(r.displayHcpMap).toEqual({ a: 10, b: 12 })
    expect(r.courseHcpMap).toEqual({ a: 5, b: 3 })
    // Si la pública cubre a todos los que /hcp resolvió con un hándicap (c sin índice no cuenta), se queda entera.
    const cubierta = aplicarHcpConSesion({ ...publico, displayHcpMap: { a: 4, b: 6 }, sinIndice: [] }, {
      courseHcpMap: { a: 2, b: 3, c: 0 }, courseHcpCompletoMap: { a: 4, b: 6, c: 0 }, displayHcpMap: { a: 8, b: 12, c: 0 }, sinIndice: ['c'],
      escalaDelHcpSinLeer: true,
    })
    expect(cubierta.displayHcpMap).toEqual({ a: 4, b: 6 })
    // Con la escala leída, manda la privada como siempre.
    const bien = aplicarHcpConSesion(publico, { courseHcpMap: { b: 6 }, courseHcpCompletoMap: { b: 12 }, displayHcpMap: { b: 7 }, sinIndice: [] })
    expect(bien.displayHcpMap.b).toBe(7)
  })
})

describe('loadHcpConSesion / rehidratarHandicaps', () => {
  it('401 → sin-sesion · 5xx → error · ok → data', async () => {
    const { loadHcpConSesion } = await import('./ronda-libre-live-api')
    mockFetch(async () => new Response('{}', { status: 401 }))
    expect(await loadHcpConSesion('X')).toEqual({ status: 'sin-sesion' })
    mockFetch(async () => new Response('{}', { status: 503 }))
    expect(await loadHcpConSesion('X')).toEqual({ status: 'error' })
    const data = { courseHcpMap: { a: 1 }, courseHcpCompletoMap: { a: 1 }, displayHcpMap: { a: 1 }, sinIndice: [] }
    mockFetch(async () => new Response(JSON.stringify(data), { status: 200 }))
    expect(await loadHcpConSesion('X')).toEqual({ status: 'ok', data })
  })
  it('devuelve el handicap a jugadores y equipos sólo para los ids que vinieron', async () => {
    const { rehidratarHandicaps } = await import('./ronda-libre-live-api')
    const r = rehidratarHandicaps(
      { ronda_libre_jugadores: [{ id: 'a', handicap: null }, { id: 'b', handicap: null }] },
      [{ id: 'e', handicap_equipo: null }],
      { courseHcpMap: {}, courseHcpCompletoMap: {}, displayHcpMap: {}, sinIndice: [], handicapPorJugador: { a: 8 }, handicapPorEquipo: { e: 5 } },
    )
    expect(r.ronda.ronda_libre_jugadores).toEqual([{ id: 'a', handicap: 8 }, { id: 'b', handicap: null }])
    expect(r.equipos).toEqual([{ id: 'e', handicap_equipo: 5 }])
  })
})
