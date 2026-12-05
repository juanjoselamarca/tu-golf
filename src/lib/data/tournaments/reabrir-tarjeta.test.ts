import { describe, it, expect, vi, afterEach } from 'vitest'
import { pedirReabrirTarjeta, MENSAJE_NO_SE_REABRIO, MENSAJE_SIN_SENAL_AL_REABRIR } from './reabrir-tarjeta'

function responde(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
}
afterEach(() => vi.unstubAllGlobals())

describe('pedirReabrirTarjeta', () => {
  it('manda reopen_tarjeta con el torneo y el grupo; 200 = ok', async () => {
    responde(200, { success: true })
    await expect(pedirReabrirTarjeta('t1', 'g1')).resolves.toEqual({ estado: 'ok' })
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/game')
    expect(JSON.parse(init.body as string)).toEqual({ action: 'reopen_tarjeta', tournament_id: 't1', grupo_id: 'g1' })
  })

  it('409 tarjeta_en_curso cuenta como hecho (doble toque o reintento que ya entró)', async () => {
    responde(409, { error: 'La tarjeta ya está abierta.', code: 'tarjeta_en_curso' })
    await expect(pedirReabrirTarjeta('t1', 'g1')).resolves.toEqual({ estado: 'ok' })
  })

  it('otros rechazos traen el mensaje del servidor (torneo cerrado, ajena)', async () => {
    responde(409, { error: 'El torneo está cerrado. Reabre el torneo primero.' })
    await expect(pedirReabrirTarjeta('t1', 'g1')).resolves.toEqual({ estado: 'error', mensaje: 'El torneo está cerrado. Reabre el torneo primero.', sinRespuesta: false })
    responde(500, 'no json')
    await expect(pedirReabrirTarjeta('t1', 'g1')).resolves.toEqual({ estado: 'error', mensaje: MENSAJE_NO_SE_REABRIO, sinRespuesta: false })
  })

  it('sin red: sinRespuesta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(pedirReabrirTarjeta('t1', 'g1')).resolves.toEqual({ estado: 'error', mensaje: MENSAJE_SIN_SENAL_AL_REABRIR, sinRespuesta: true })
  })
})
