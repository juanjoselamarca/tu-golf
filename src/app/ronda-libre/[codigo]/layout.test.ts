import { describe, expect, it, vi } from 'vitest'
import { vistaPreviaDeLaFoto } from '@/lib/eventos/galeria-de-portada'
import { fotoDeLaRonda } from '@/lib/share-card/foto'
import { SITE_URL } from '@/lib/site-url'
import { generateMetadata } from './layout'

const bundle = vi.hoisted(() => ({ actual: {} as unknown }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/data/ronda-metadata', () => ({ loadRondaMetadata: async () => bundle.actual }))

const hoyos = (n: number, golpes: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, golpes]))
const PAR_4 = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 4]))

async function vistaPrevia(jugadores: Array<{ nombre: string; scores: Record<string, number> }>, extra: Record<string, unknown> = {}, parMap: Record<number, number> = PAR_4, teamCount = 0) {
  bundle.actual = {
    ronda: { course_name: 'C.G. Los Leones', estado: 'en_curso', holes: 9, hoyo_inicio: 1, formato_juego: 'stroke_play', modo_juego: 'gross', ronda_libre_jugadores: jugadores, ...extra },
    parMap, teamCount,
  }
  const m = await generateMetadata({ params: Promise.resolve({ codigo: 'ABC123' }) })
  return `${m.title} | ${m.description}`
}

describe('vista previa del link de una ronda (#1277, #1294)', () => {
  const ana = { nombre: 'Ana', scores: hoyos(9, 4) }
  const beto = { nombre: 'Beto', scores: hoyos(9, 5) }
  const cerrada = { estado: 'finalizada' }

  it('en juego: club y «En vivo», sin nombres ni scores', async () => {
    const texto = await vistaPrevia([ana, beto])
    expect(texto).toBe('En vivo · C.G. Los Leones — Golfers+ | Stroke Play Gross · 2 jugadores')
  })
  it('finalizada: quién ganó', async () => {
    expect(await vistaPrevia([beto, ana], cerrada)).toBe('Resultado final · C.G. Los Leones — Golfers+ | Ana ganó con E · Stroke Play Gross · 2 jugadores')
  })
  it('finalizada y solo: no «ganó»', async () => {
    expect(await vistaPrevia([beto], cerrada)).toContain('Beto hizo +9 · Stroke Play Gross · 1 jugador')
  })
  it('sin cancha: golpes, y gana quien va primero en la tabla', async () => {
    expect(await vistaPrevia([{ nombre: 'Beto', scores: hoyos(2, 5) }, ana], cerrada, {})).toContain('Ana ganó con 36 golpes')
  })
  it('empate en la punta: no nombra a nadie', async () => {
    expect(await vistaPrevia([ana, { ...beto, scores: hoyos(9, 4) }], cerrada)).not.toMatch(/Ana|Beto/)
  })
  it.each([{ modo_juego: 'neto' }, { formato_juego: 'stableford' }, { formato_juego: 'match_play' }])('%o: no nombra ganador', async extra => {
    expect(await vistaPrevia([ana, beto], { ...extra, ...cerrada })).not.toMatch(/Ana|Beto/)
  })
  it('por equipos cuenta equipos', async () => {
    const texto = await vistaPrevia([ana], { formato_juego: 'scramble' }, PAR_4, 2)
    expect(texto).toContain('2 equipos')
    expect(texto).not.toContain('jugador')
  })
  it('la imagen es la foto de la ronda, grande y con dirección completa', async () => {
    await vistaPrevia([ana])
    const m = await generateMetadata({ params: Promise.resolve({ codigo: 'ABC123' }) })
    const url = `${SITE_URL}${vistaPreviaDeLaFoto(fotoDeLaRonda('ABC123'))}`
    expect(m.openGraph?.images).toMatchObject([{ url, width: 1200, height: 630 }])
    expect(m.twitter).toMatchObject({ card: 'summary_large_image', images: [{ url }] })
  })
})
