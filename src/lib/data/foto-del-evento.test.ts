import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/tournaments/viewer-access', () => ({ getViewerTournamentAccess: vi.fn() }))
import { fotoPermitida, limpiarFotosDelEvento, prefijoPublicoDelEvento } from './foto-del-evento'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { GALERIA_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'

const SB = 'https://x.supabase.co'

describe('fotoPermitida: lo único que se guarda como foto del evento', () => {
  it('quitar (null) y las fotos de la galería', () => {
    expect(fotoPermitida(null, 'ev1', SB)).toBe(true)
    expect(fotoPermitida(GALERIA_DE_PORTADA[2].src, 'ev1', SB)).toBe(true)
  })
  it('una subida a la carpeta de ESTE evento', () => {
    expect(fotoPermitida(`${prefijoPublicoDelEvento(SB, 'ev1')}123.jpg`, 'ev1', SB)).toBe(true)
  })
  it('nunca la carpeta de otro evento, otra ruta ni otra web', () => {
    expect(fotoPermitida(`${prefijoPublicoDelEvento(SB, 'ev2')}123.jpg`, 'ev1', SB)).toBe(false)
    expect(fotoPermitida(`${prefijoPublicoDelEvento(SB, 'ev1')}../ev2/1.jpg`, 'ev1', SB)).toBe(false)
    expect(fotoPermitida(`${prefijoPublicoDelEvento(SB, 'ev1')}a/1.jpg`, 'ev1', SB)).toBe(false)
    expect(fotoPermitida('https://augusta.com/foto.jpg', 'ev1', SB)).toBe(false)
    expect(fotoPermitida('/home/hero-2.webp', 'ev1', SB)).toBe(false)
  })
})

describe('limpiarFotosDelEvento: la reemplazada y las no guardadas se van; la en uso, nunca', () => {
  function storage(nombres: string[]) {
    const remove = vi.fn(async () => ({ error: null }))
    const list = vi.fn(async () => ({ data: nombres.map((name) => ({ name })), error: null }))
    vi.mocked(createAdminClient).mockReturnValue({ storage: { from: () => ({ list, remove }) } } as never)
    return { list, remove }
  }
  const subida = (n: string) => `${prefijoPublicoDelEvento(SB, 'ev1')}${n}`

  it('borra todo menos las que se conservan', async () => {
    const { list, remove } = storage(['1.jpg', '2.jpg', '3.jpg'])
    await limpiarFotosDelEvento('ev1', [subida('3.jpg'), null], SB)
    expect(list).toHaveBeenCalledWith('eventos/ev1', { limit: 1000 })
    expect(remove).toHaveBeenCalledWith(['eventos/ev1/1.jpg', 'eventos/ev1/2.jpg'])
  })
  it('al subir conserva la guardada de CADA torneo aunque difieran (ninguno queda sin su foto)', async () => {
    const { remove } = storage(['1.jpg', '2.jpg', '3.jpg', '4.jpg'])
    await limpiarFotosDelEvento('ev1', [subida('1.jpg'), subida('2.jpg'), subida('4.jpg')], SB)
    expect(remove).toHaveBeenCalledWith(['eventos/ev1/3.jpg'])
  })
  it('el segundo torneo con su portada propia (drafts/…, fuera de la carpeta del evento): no borra NADA', async () => {
    const { remove } = storage(['1.jpg', '2.jpg'])
    const propia = `${SB}/storage/v1/object/public/tournament-covers/drafts/d9/1765.jpg`
    await limpiarFotosDelEvento('ev1', [subida('1.jpg'), propia, subida('2.jpg')], SB)
    expect(remove).not.toHaveBeenCalled()
  })
  it('guardada una de la galería: se van todas las subidas', async () => {
    const { remove } = storage(['1.jpg'])
    await limpiarFotosDelEvento('ev1', [GALERIA_DE_PORTADA[0].src], SB)
    expect(remove).toHaveBeenCalledWith(['eventos/ev1/1.jpg'])
  })
  it('una URL a conservar que no se reconoce: no borra NADA', async () => {
    const { list, remove } = storage(['1.jpg'])
    await limpiarFotosDelEvento('ev1', ['https://otro.supabase.co/storage/v1/object/public/tournament-covers/eventos/ev1/1.jpg'], SB)
    expect(list).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })
  it('Storage falla: no lanza (la foto ya quedó guardada)', async () => {
    vi.mocked(createAdminClient).mockReturnValue({ storage: { from: () => ({ list: async () => ({ data: null, error: new Error('x') }), remove: vi.fn() }) } } as never)
    await expect(limpiarFotosDelEvento('ev1', [], SB)).resolves.toBeUndefined()
  })
})
