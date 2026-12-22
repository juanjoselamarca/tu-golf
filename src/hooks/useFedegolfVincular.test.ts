import { describe, it, expect, vi } from 'vitest'
import { normalizeRut, traerTarjetasTrasVincular } from './useFedegolfVincular'

describe('normalizeRut', () => {
  it('quita puntos y normaliza a cuerpo-guion-dv', () => {
    expect(normalizeRut('12.345.678-9')).toBe('12345678-9')
  })

  it('inserta el guion cuando viene sin él', () => {
    expect(normalizeRut('123456789')).toBe('12345678-9')
  })

  it('pone en mayúscula el dígito verificador K', () => {
    expect(normalizeRut('7.654.321-k')).toBe('7654321-K')
  })

  it('recorta espacios sobrantes', () => {
    expect(normalizeRut('  12345678-9  ')).toBe('12345678-9')
  })

  it('no rompe con entrada muy corta', () => {
    expect(normalizeRut('1')).toBe('1')
    expect(normalizeRut('')).toBe('')
  })
})

describe('traerTarjetasTrasVincular', () => {
  it('pide el sync de tarjetas y dice si quedaron guardadas', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true, capturadas: 5 })))
    expect(await traerTarjetasTrasVincular(f as unknown as typeof fetch)).toBe(true)
    expect(f).toHaveBeenCalledWith('/api/fedegolf/sync-tarjetas', expect.objectContaining({ method: 'POST' }))
  })

  it('nunca lanza: red caída o FedeGolf sin tarjetas → false', async () => {
    expect(await traerTarjetasTrasVincular((async () => { throw new Error('red') }) as unknown as typeof fetch)).toBe(false)
    expect(await traerTarjetasTrasVincular((async () => new Response(JSON.stringify({ ok: false, error: 'login-pagina' }))) as unknown as typeof fetch)).toBe(false)
  })

  it('no deja esperando: pasado el tope corta y sigue', async () => {
    const colgado = ((_u: string, init: RequestInit) => new Promise<Response>((_r, rechazar) => {
      init.signal?.addEventListener('abort', () => rechazar(new Error('abortado')))
    })) as unknown as typeof fetch
    expect(await traerTarjetasTrasVincular(colgado, 20)).toBe(false)
  })
})
