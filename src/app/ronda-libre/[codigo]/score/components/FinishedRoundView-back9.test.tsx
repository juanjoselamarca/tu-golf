// 19-oct (#602, revisión Fable) — Pantalla de fin de ronda de un 9h desde el 10:
//  - los birdies netos reparten los 5 golpes del CH (antes el SI se normalizaba sobre 1-9
//    ausentes y con SI de catálogo 18h sólo caían 2 golpes);
//  - la mini tarjeta pinta los hoyos 10-18 bajo "IN" (antes 1-9 vacíos bajo "OUT").
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FinishedRoundView } from './FinishedRoundView'
import type { RondaLibre, HoleData } from '@/types/ronda'
import type { ImagenDelResultado } from '@/golf/share/imagen-del-resultado'

const generarImagen = vi.hoisted(() => vi.fn(async (_imagen: ImagenDelResultado) => new Blob()))
vi.mock('@/lib/share-card/generar', async (original) => ({ ...(await original<typeof import('@/lib/share-card/generar')>()), generarImagen }))
vi.mock('@/lib/share-card/foto', async (original) => ({ ...(await original<typeof import('@/lib/share-card/foto')>()), cargarFotoDeLaGaleria: async () => null }))
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

const back = <T,>(f: (h: number, i: number) => T) => Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 10, f(i + 10, i)]))
const parMap = back(() => 4) as Record<number, number>
const holeDataMap = back((h, i) => ({ numero: h, par: 4, stroke_index: 2 * i + 2, yardaje: null })) as Record<number, HoleData>
const ronda = {
  id: 'r1', codigo: 'BACK9', course_name: 'Club de Polo', holes: 9, hoyo_inicio: 10, estado: 'finalizada',
  modo_juego: 'neto', formato_juego: 'stroke_play', ronda_libre_jugadores: [{ id: 'j1', nombre: 'Alberto', scores: {} }],
} as unknown as RondaLibre

describe('FinishedRoundView — 9 hoyos desde el 10', () => {
  it('birdies netos con los 5 golpes del CH y mini tarjeta 10-18 en IN', () => {
    render(
      <FinishedRoundView
        ronda={ronda} cancha="Club de Polo" finalScore={{ gross: 36, totalPar: 36, golpes: back(() => 4) as Record<number, number> }} rondaCerrada hcpAMostrar={() => null} historicalRoundId={null} activeJugadorId="j1"
        jugadores={[]} scores={{ j1: back(() => 4) as Record<number, number> }} parMap={parMap} playerHcp={{ j1: 5 }}
        holeDataMap={holeDataMap} codigo="BACK9" showStableford={false} soloGross={false} totalStableford={0}
        isMatchPlay={false} matchResult={null} onContinueScoring={() => {}}
      />,
    )
    expect(screen.getByText('5 birdies')).toBeTruthy() // 4 en par 4 − 1 golpe en 5 hoyos
    expect(screen.getAllByText('IN').length).toBeGreaterThan(0)
    expect(screen.queryByText('OUT')).toBeNull()
    expect(screen.getAllByText('18').length).toBeGreaterThan(0)
  })

  it('neto y sin índice (`soloGross`): 9 pares no son birdies aunque llegue un hándicap', () => {
    render(
      <FinishedRoundView
        ronda={ronda} cancha="Club de Polo" finalScore={{ gross: 36, totalPar: 36, golpes: back(() => 4) as Record<number, number> }} rondaCerrada hcpAMostrar={() => null} historicalRoundId={null} activeJugadorId="j1"
        jugadores={[]} scores={{ j1: back(() => 4) as Record<number, number> }} parMap={parMap} playerHcp={{ j1: 5 }}
        holeDataMap={holeDataMap} codigo="BACK9" showStableford={false} soloGross totalStableford={0}
        isMatchPlay={false} matchResult={null} onContinueScoring={() => {}}
      />,
    )
    expect(screen.queryByText(/birdie/)).toBeNull()
  })

  it('comparte la imagen de su tarjeta: los golpes anotados, hoyos 10-18; sin índice no dice puntos ni neto', async () => {
    generarImagen.mockClear()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
    render(
      <FinishedRoundView
        ronda={{ ...ronda, formato_juego: 'stableford' }} cancha="Club de Polo" finalScore={{ gross: 36, totalPar: 36, golpes: back(() => 4) as Record<number, number> }} rondaCerrada hcpAMostrar={() => null} historicalRoundId={null}
        activeJugadorId="j1" jugadores={[]} scores={{ j1: back(() => 4) as Record<number, number> }} parMap={parMap} playerHcp={{ j1: 5 }}
        holeDataMap={holeDataMap} codigo="BACK9" showStableford={false} soloGross totalStableford={0}
        isMatchPlay={false} matchResult={null} onContinueScoring={() => {}}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Compartir/ }))
    await waitFor(() => expect(generarImagen).toHaveBeenCalled())
    const imagen = generarImagen.mock.calls[0][0]
    expect(imagen.columnas.at(-1)).toBe('Gross')
    expect(imagen.filas[0].valores.at(-1)).toBe('36')
    expect(imagen.tarjeta!.map(m => m.rotulo)).toEqual(['IN'])
    expect(JSON.stringify(imagen)).not.toMatch(/Neto|Puntos/)
    vi.unstubAllGlobals()
  })

  it('cerrada sin anotar nada: no hay tarjeta que compartir', () => {
    render(
      <FinishedRoundView
        ronda={ronda} cancha="Club de Polo" finalScore={{ gross: 0, totalPar: 0, golpes: {} }} rondaCerrada hcpAMostrar={() => null} historicalRoundId={null}
        activeJugadorId="j1" jugadores={[]} scores={{ j1: {} }} parMap={parMap} playerHcp={{ j1: 5 }}
        holeDataMap={holeDataMap} codigo="BACK9" showStableford={false} soloGross={false} totalStableford={0}
        isMatchPlay={false} matchResult={null} onContinueScoring={() => {}}
      />,
    )
    expect(screen.queryByRole('button', { name: /^Compartir/ })).toBeNull()
  })
})
