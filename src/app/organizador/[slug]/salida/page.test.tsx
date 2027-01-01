// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const m = vi.hoisted(() => ({ hoja: vi.fn(), copiar: vi.fn(), showError: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'copa' }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/clipboard', () => ({ copyToClipboard: m.copiar }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: m.showError }) }))
vi.mock('@/lib/data/tournaments/hoja-salida', async (original) => ({ ...(await original<object>()), cargarHojaSalida: m.hoja }))

import HojaSalidaPage from './page'

const tournament = { name: 'Copa', course_name: 'Club', date_start: null, tees: 'azul', hole_count: 18, hoyo_inicio: 1, format: 'stroke_play', formato_juego: null }

beforeEach(() => { vi.clearAllMocks() })
afterEach(cleanup)

describe('Hoja de salida del organizador', () => {
  it('sin inscritos no ofrece copiar, imprimir ni compartir una hoja vacía', async () => {
    m.hoja.mockResolvedValue({ tournament, groups: [] })
    render(<HojaSalidaPage />)
    await screen.findByText(/Todavía no hay inscritos/)
    for (const name of ['Copiar texto', 'Imprimir', 'Compartir']) expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('si el navegador no deja copiar, lo dice (antes el botón no hacía nada)', async () => {
    m.hoja.mockResolvedValue({ tournament, groups: [{ name: 'Sin grupo', tee_time: null, players: [{ name: 'Beto', handicap: 10 }] }] })
    m.copiar.mockResolvedValue(false)
    render(<HojaSalidaPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar texto' }))
    await waitFor(() => expect(m.showError).toHaveBeenCalledWith('No se copió', expect.any(String)))
    expect(screen.queryByText('✓ Copiado')).toBeNull()
  })
})
