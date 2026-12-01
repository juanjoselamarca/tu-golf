/**
 * P2-2: si el servidor no pudo armar el en vivo de un visor sin sesión, el navegador lo arma desde
 * `/api/torneo/[slug]/live` (la misma respuesta cacheada del polling) y reintenta solo.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import type { ResultadoTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'

const respuestas: ResultadoTorneoEnVivo[] = []
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({
  loadTorneoEnVivo: vi.fn(async () => respuestas.shift() ?? { status: 'transient' }),
}))
vi.mock('./LiveView', () => ({
  default: ({ tournament, conSesion, audiencia }: { tournament: { name: string }; conSesion: boolean; audiencia: string }) =>
    <p>LIVEVIEW {tournament.name} {audiencia} {conSesion ? 'con-sesion' : 'anonimo'}</p>,
}))

import { loadTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import EnVivoDesdeLive from './EnVivoDesdeLive'

const ok = { status: 'ok', edadSegundos: 0, data: {
  tournament: { slug: 'copa', name: 'Copa Verano' }, players: [], teams: [], categories: [], groups: [],
} } as unknown as ResultadoTorneoEnVivo

beforeEach(() => { respuestas.length = 0; vi.useFakeTimers(); vi.mocked(loadTorneoEnVivo).mockClear() })
afterEach(() => vi.useRealTimers())

describe('EnVivoDesdeLive', () => {
  it('mientras /live no responde dice que está cargando; reintenta solo y pinta el en vivo del anónimo', async () => {
    respuestas.push({ status: 'transient' }, ok)
    render(<EnVivoDesdeLive slug="copa" />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('status').textContent).toMatch(/Cargando el marcador/)
    await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
    expect(screen.getByText('LIVEVIEW Copa Verano player anonimo')).toBeTruthy()
    expect(loadTorneoEnVivo).toHaveBeenCalledWith('copa')
  })
})
