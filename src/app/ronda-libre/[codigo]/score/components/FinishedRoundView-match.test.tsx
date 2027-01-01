// Fable #950 P2-g — Fin de ronda de match play neto: los birdies netos salen de los golpes del MATCH (diferencia
// de CH, LB-2), no del CH completo de cada uno. CH 10 vs 5 en 9 hoyos: el de 10 recibe 5, no 10.
import { describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FinishedRoundView } from './FinishedRoundView'
import { matchDeLaRonda } from '@/golf/ronda-libre/match-de-la-ronda'
import type { RondaLibre, HoleData } from '@/types/ronda'
import type { ImagenDelResultado } from '@/golf/share/imagen-del-resultado'

const generarImagen = vi.hoisted(() => vi.fn(async (_imagen: ImagenDelResultado) => new Blob()))
vi.mock('@/lib/share-card/generar', async (original) => ({ ...(await original<typeof import('@/lib/share-card/generar')>()), generarImagen }))
vi.mock('@/lib/share-card/foto', async (original) => ({ ...(await original<typeof import('@/lib/share-card/foto')>()), cargarFotoDeLaGaleria: async () => null }))

vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

const nueve = <T,>(f: (h: number) => T) => Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, f(i + 1)]))
const parMap = nueve(() => 4) as Record<number, number>
const holeDataMap = nueve((h) => ({ numero: h, par: 4, stroke_index: h, yardaje: null })) as Record<number, HoleData>
const jugadores = [{ id: 'j1', nombre: 'Ana', scores: {} }, { id: 'j2', nombre: 'Beto', scores: {} }]
const ronda = {
  id: 'r1', codigo: 'MATCH', course_name: 'Los Leones', holes: 9, hoyo_inicio: 1, estado: 'finalizada',
  modo_juego: 'neto', formato_juego: 'match_play', ronda_libre_jugadores: jugadores,
} as unknown as RondaLibre

describe('FinishedRoundView — match play neto', () => {
  it('par en los 9 con CH 10 vs 5 → 5 birdies del match (no 9 con el CH completo)', () => {
    const scores = { j1: nueve(() => 4) as Record<number, number>, j2: nueve(() => 4) as Record<number, number> }
    const playerHcp = { j1: 10, j2: 5 }
    const hoyos = Object.values(holeDataMap).map((h) => ({ numero: h.numero, par: h.par, stroke_index: h.stroke_index }))
    const matchResult = matchDeLaRonda({ ronda, scoresPorJugador: scores, hoyos, courseHcpPorJugador: playerHcp })
    render(
      <FinishedRoundView
        ronda={ronda} cancha="C.G. Los Leones" finalScore={{ gross: 36, totalPar: 36, golpes: scores.j1 }} rondaCerrada hcpAMostrar={() => null} historicalRoundId={null} activeJugadorId="j1"
        jugadores={[]} scores={scores} parMap={parMap} playerHcp={playerHcp}
        holeDataMap={holeDataMap} codigo="MATCH" showStableford={false} soloGross={false} totalStableford={0}
        isMatchPlay matchResult={matchResult} onContinueScoring={() => {}}
      />,
    )
    expect(screen.getByText('5 birdies')).toBeTruthy()
  })

  /** Beto gana los `hoyosJugados`. Los que faltan se le estimaron a Ana en su tarjeta (41). */
  function compartir(hoyosJugados: number[], rondaCerrada: boolean) {
    generarImagen.mockClear()
    const jugados = (n: number) => Object.fromEntries(hoyosJugados.map(h => [h, n])) as Record<number, number>
    const scores = { j1: jugados(5), j2: jugados(4) }
    const gross = { ...ronda, modo_juego: 'gross' } as RondaLibre
    const hoyos = Object.values(holeDataMap).map((h) => ({ numero: h.numero, par: h.par, stroke_index: h.stroke_index }))
    const matchResult = matchDeLaRonda({ ronda: gross, scoresPorJugador: scores, hoyos, courseHcpPorJugador: {} })
    render(
      <FinishedRoundView
        ronda={gross} cancha="C.G. Los Leones" finalScore={{ gross: 41, totalPar: 36, golpes: { ...nueve(() => 4), ...jugados(5) } }} rondaCerrada={rondaCerrada} hcpAMostrar={() => null}
        historicalRoundId={null} activeJugadorId="j1" jugadores={[]} scores={scores} parMap={parMap} playerHcp={{}}
        holeDataMap={holeDataMap} codigo="MATCH" showStableford={false} soloGross={false} totalStableford={0}
        isMatchPlay matchResult={matchResult} onContinueScoring={() => {}}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Compartir/ }))
  }

  it('quien perdió 5&4 comparte el resultado del match, en la imagen y en el texto, no su gross', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
    compartir([1, 2, 3, 4, 5], false)
    await waitFor(() => expect(generarImagen).toHaveBeenCalled())
    const { duelo } = generarImagen.mock.calls[0][0]
    expect(duelo?.marcador).toBe('5&4')
    expect(duelo?.lados.map(l => [l.nombre, l.adelante])).toEqual([['Ana', false], ['Beto', true]])
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null)
    fireEvent.click(screen.getByRole('button', { name: /WhatsApp/ }))
    await waitFor(() => expect(abrir).toHaveBeenCalled())
    const whatsapp = decodeURIComponent(String(abrir.mock.calls[0][0]))
    expect(whatsapp).toContain('Beto ganó 5&4 en C.G. Los Leones')
    expect(whatsapp).toContain('/ronda-libre/MATCH')
    expect(whatsapp).not.toContain('41')
    vi.unstubAllGlobals()
  })

  it('sin definir y con la ronda abierta va solo el link en vivo; cerrada, dice cómo iba', async () => {
    const share = vi.fn(async (_: ShareData) => {})
    Object.assign(navigator, { share })
    compartir([1, 2], false)
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(share.mock.calls[0][0].text).toBe('Ronda en vivo en C.G. Los Leones. Síguela hoyo a hoyo:')
    expect(generarImagen).not.toHaveBeenCalled()
    cleanup()
    // Cerrado en el marcador pero con el hoyo 3 saltado: al anotarlo cambia el margen, así que tampoco se anuncia.
    compartir([1, 2, 4, 5, 6, 7], false)
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2))
    expect(share.mock.calls[1][0].text).toBe('Ronda en vivo en C.G. Los Leones. Síguela hoyo a hoyo:')
    expect(generarImagen).not.toHaveBeenCalled()
    cleanup()
    compartir([1, 2], true)
    await waitFor(() => expect(generarImagen).toHaveBeenCalled())
    expect(generarImagen.mock.calls[0][0].titulo).toBe('Sin definir')
    cleanup()
    // Cerrada con el 3 saltado: el ganador ya no puede cambiar y la pantalla lo dice, así que la imagen también.
    compartir([1, 2, 4, 5, 6, 7], true)
    await waitFor(() => expect(generarImagen).toHaveBeenCalledTimes(2))
    const { titulo, duelo } = generarImagen.mock.calls[1][0]
    expect([titulo, duelo?.marcador, duelo?.lados[1].adelante]).toEqual(['Resultado final', '5&4', true])
    cleanup()
    // Sin marcador (el rival sin hoyos): nunca la tarjeta personal con hoyos estimados.
    generarImagen.mockClear()
    share.mockClear()
    compartir([], true)
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(share.mock.calls[0][0].text).toBe('Match Play en C.G. Los Leones — Mira la tarjeta')
    expect(generarImagen).not.toHaveBeenCalled()
    delete (navigator as { share?: unknown }).share
  })
})
