import { describe, expect, it, vi } from 'vitest'
import { generateMetadata } from './layout'

const bundle = vi.hoisted(() => ({ actual: {} as unknown }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/data/ronda-metadata', () => ({ loadRondaMetadata: async () => bundle.actual }))

const hoyos = (n: number, golpes: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, golpes]))
const PAR_4 = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 4]))

async function vistaPrevia(jugadores: Array<{ nombre: string; scores: Record<string, number> }>, extra: Record<string, unknown> = {}, parMap: Record<number, number> = PAR_4) {
  bundle.actual = {
    ronda: { course_name: 'C.G. Los Leones', estado: 'en_curso', holes: 9, hoyo_inicio: 1, formato_juego: 'stroke_play', modo_juego: 'gross', ronda_libre_jugadores: jugadores, ...extra },
    parMap, teamCount: 0,
  }
  const m = await generateMetadata({ params: Promise.resolve({ codigo: 'ABC123' }) })
  return `${m.title} | ${m.description}`
}

describe('vista previa del link de una ronda (#1277)', () => {
  const ana = { nombre: 'Ana', scores: hoyos(9, 4) }

  it('sin cancha: lidera quien va primero en la tabla, no quien lleva menos hoyos', async () => {
    const texto = await vistaPrevia([{ nombre: 'Beto', scores: hoyos(2, 5) }, ana], {}, {})
    expect(texto).toContain('Ana lidera con 36 golpes')
  })
  it('empate en la punta: no nombra a nadie, aunque lleven distintos hoyos', async () => {
    expect(await vistaPrevia([ana, { nombre: 'Beto', scores: hoyos(3, 4) }])).not.toMatch(/Ana|Beto/)
  })
  it('finalizada: ganó, no lidera', async () => {
    const texto = await vistaPrevia([ana, { nombre: 'Beto', scores: hoyos(9, 5) }], { estado: 'finalizada' })
    expect(texto).toContain('Ana ganó con E. 2 jugadores')
    expect(texto).not.toMatch(/lidera| va /)
  })
  it.each([{ modo_juego: 'neto' }, { formato_juego: 'stableford' }, { formato_juego: 'match_play' }])('%o: no nombra líder', async extra => {
    expect(await vistaPrevia([ana, { nombre: 'Beto', scores: hoyos(9, 5) }], extra)).not.toMatch(/Ana|Beto/)
  })
})
