import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildLeaderboardShareData } from './share'
import { buildLeaderboard } from './leaderboard'
import { compartirLeaderboard, encabezadoDeRondaLibre, tarjetaIndividual } from '@/lib/share-card'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import type { Jugador, ModoJuego, RondaLibre } from '@/types/ronda'

// Lo que de verdad sale del teléfono con «Compartir resultado» (#1277): el texto y los golpes de la imagen.
const BACK9 = [10, 11, 12, 13, 14, 15, 16, 17, 18]
const parMap = Object.fromEntries(BACK9.map((h, i) => [h, i === 0 ? 5 : 4])) // par 37
const siMap = Object.fromEntries(BACK9.map((h, i) => [h, i + 1]))
const jugador = (nombre: string, sobrePar: number, hoyos = BACK9) => ({
  id: nombre, nombre, user_id: null, handicap: 0,
  scores: Object.fromEntries(hoyos.map((h, i) => [h, parMap[h] + (i < sobrePar ? 1 : 0)])),
}) as unknown as Jugador

function datos(jugadores: Jugador[], modo: ModoJuego, isFinished: boolean, courseHcpMap: Record<string, number> = {}, formato = 'stroke_play') {
  const ronda = {
    course_name: 'C.G. Los Leones', holes: 9, hoyo_inicio: 10, modo_juego: modo, formato_juego: formato, ronda_libre_jugadores: jugadores,
  } as unknown as RondaLibre
  const leaderboard = buildLeaderboard({
    jugadores, holes: 9, hoyoInicio: 10, parMap, siMap, courseHcpMap, modoJuego: modo, formatoJuego: formato as 'stroke_play', tablaStableford: TABLA_STABLEFORD_OFICIAL,
  })
  return buildLeaderboardShareData({ ronda, leaderboard, equipos: [], parMap, siMap, courseHcpMap, fechaDisplay: '30 dic', codigo: 'ABC123', isFinished })
}

let dibujado: string[] = []
async function loQueSeComparte(d: ReturnType<typeof datos>) {
  dibujado = []
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => k === 'fillText' ? (x: string) => { dibujado.push(x) } : k in t ? t[k as string] : k === 'measureText' ? () => ({ width: 10 }) : () => ({ addColorStop: () => {} }),
    set: (t, k, v) => { t[k as string] = v; return true },
  })
  const share = vi.fn(async (_: ShareData) => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(f => f(new Blob(['x'])))
  vi.stubGlobal('navigator', { share, canShare: () => true })
  await compartirLeaderboard(d)
  return share.mock.calls[0][0].text
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('compartir el resultado de una ronda libre', () => {
  const ana = jugador('Ana', 1), beto = jugador('Beto', 3)

  it('neto: nombra al líder de la tabla, no al de menos golpes, y lleva el link de la ronda', async () => {
    expect(await loQueSeComparte(datos([ana, beto], 'neto', true, { Ana: 0, Beto: 9 })))
      .toMatch(/^Beto ganó con -6 neto en C\.G\. Los Leones — Mira la tarjeta https:.*\/ronda-libre\/ABC123$/)
  })
  it('en juego: va, no ganó; ni en el texto ni en el título de la imagen', async () => {
    const d = datos([jugador('Ana', 1, [10, 11, 12]), beto], 'gross', false)
    expect(await loQueSeComparte(d)).toContain('Ana va 14 (+1)')
    expect(encabezadoDeRondaLibre(tarjetaIndividual(d, d.players[0])).titulo).toBe('LÍDER DE LA RONDA')
  })
  it('los golpes son los anotados: par 37 saliendo por el 10, no un par 36 supuesto', () => {
    const d = datos([beto, ana], 'gross', true)
    const t = tarjetaIndividual(d, d.players[0])
    expect([t.scoreGross, t.ranking!.map(f => f.score)]).toEqual([38, [38, 40]])
  })
  it('neto: el número grande va rotulado y cada fila lleva su total neto', () => {
    const d = datos([ana, beto], 'neto', true, { Ana: 0, Beto: 9 })
    const t = tarjetaIndividual(d, d.players[0])
    expect([t.scoreEsNeto, t.scoreDiff, t.ranking!.map(f => f.score)]).toEqual([true, -6, [31, 38]])
  })
  it('en juego: el badge dice cuántos hoyos lleva; terminada, no', () => {
    const jugadores = [jugador('Ana', 1, [10, 11, 12]), beto]
    const enJuego = datos(jugadores, 'gross', false), cerrada = datos([ana, beto], 'gross', true)
    expect(tarjetaIndividual(enJuego, enJuego.players[0]).hoyosAnotados).toBe(3)
    expect(tarjetaIndividual(cerrada, cerrada.players[0]).hoyosAnotados).toBeUndefined()
  })

  // Beto gana hoyos pero lleva más golpes: Ana tiene menos golpes y va abajo en el match.
  const match = (hoyos: number[], golpesBeto: (i: number) => number) => datos([
    { ...ana, scores: Object.fromEntries(hoyos.map(h => [h, 5])) } as Jugador,
    { ...beto, scores: Object.fromEntries(hoyos.map((h, i) => [h, golpesBeto(i)])) } as Jugador,
  ], 'gross', false, {}, 'match_play')

  it('match definido con la ronda abierta: ganó, en el texto y en la imagen', async () => {
    const texto = await loQueSeComparte(match([10, 11, 12, 13, 14, 15], i => i === 0 ? 15 : 4))
    expect(texto).toContain('Beto ganó 4&3')
    expect(dibujado).toEqual(expect.arrayContaining(['GANADOR DE LA RONDA', 'Beto', '4&3']))
  })
  it('match en juego: nombra a quien va arriba, no a quien lleva menos golpes', async () => {
    expect(await loQueSeComparte(match([10, 11, 12], i => i === 0 ? 15 : 4))).toContain('Match Play en vivo: 1 UP Beto')
    expect(dibujado).toEqual(expect.arrayContaining(['MATCH EN JUEGO', 'Beto']))
  })
  it('match empatado tras el último hoyo: ya no está en vivo', async () => {
    expect(await loQueSeComparte(match(BACK9, () => 5))).toContain('Match Play: All Square')
    expect(dibujado).not.toContain('MATCH EN JUEGO')
  })
})
