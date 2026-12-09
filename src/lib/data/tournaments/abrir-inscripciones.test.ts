import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { abrirInscripcionesDelTorneo } from './abrir-inscripciones'

describe('abrirInscripcionesDelTorneo', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>
  beforeEach(() => { fetchSpy = vi.spyOn(globalThis, 'fetch') })
  afterEach(() => fetchSpy.mockRestore())

  it('pide open_inscriptions a /api/game y responde ok', async () => {
    fetchSpy.mockResolvedValue(new Response('{}', { status: 200 }))
    expect(await abrirInscripcionesDelTorneo('t1')).toEqual({ ok: true })
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/game')
    expect(JSON.parse(init.body as string)).toEqual({ action: 'open_inscriptions', tournament_id: 't1' })
  })

  it('rechazo del servidor: su motivo', async () => {
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ error: 'Falta la cancha' }), { status: 400 }))
    expect(await abrirInscripcionesDelTorneo('t1')).toEqual({ ok: false, titulo: 'Error', texto: 'Falta la cancha' })
  })

  it('una página de error que no es JSON no se confunde con falta de señal', async () => {
    fetchSpy.mockResolvedValue(new Response('<html>502</html>', { status: 502 }))
    expect(await abrirInscripcionesDelTorneo('t1')).toEqual({ ok: false, titulo: 'Error', texto: 'No se pudieron abrir las inscripciones.' })
  })

  it('sin señal: «Sin conexión»', async () => {
    fetchSpy.mockRejectedValue(new TypeError('Failed to fetch'))
    const r = await abrirInscripcionesDelTorneo('t1')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.titulo).toBe('Sin conexión')
  })
})
