import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/data/tournaments/viewer-access', () => ({ getViewerTournamentAccess: vi.fn() }))
import { fotoPermitida, prefijoPublicoDelEvento } from './foto-del-evento'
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
