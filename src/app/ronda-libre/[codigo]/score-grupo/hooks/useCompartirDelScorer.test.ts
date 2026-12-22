import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const leer = vi.hoisted(() => ({ evento: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/data/torneos-dos-formatos', () => ({ fetchEventoDelTorneo: leer.evento }))
vi.mock('@/lib/error-tracking', () => ({ captureError: leer.error }))

import { loQueComparteElScorer, useCompartirDelScorer } from './useCompartirDelScorer'
import { TiempoAgotadoError } from '@/lib/red/con-timeout'
import { SITE_URL } from '@/lib/site-url'

const RYDER = { slug: 'lb-open-ryder', nombre: 'LB Open — Ryder', torneoId: 't-ryder' }
const abierto = { status: 'in_progress' }
const eventoLeido = (estado = abierto) => ({ slug: 'lb-open', nombre: 'LB Open', primero: estado, segundo: estado })

describe('qué comparte el scorer (inbox 10-dic)', () => {
  beforeEach(() => { leer.evento.mockReset(); leer.error.mockReset() })

  it('ronda libre: la ronda, como siempre', () => {
    const r = loQueComparteElScorer('ABC', null, null, { unCelularPorEquipo: false })
    expect(r.de).toBe('ronda')
    expect(r.enlaces.seguir.url).toBe(`${SITE_URL}/ronda-libre/ABC`)
  })

  it('tarjeta de un torneo de un evento: la portada del evento, con su nombre', () => {
    const r = loQueComparteElScorer('ABC', RYDER, { slug: 'lb-open', nombre: 'LB Open' }, { unCelularPorEquipo: false })
    expect(r).toEqual({ de: 'torneo', enlaces: { seguir: expect.objectContaining({ url: `${SITE_URL}/evento/lb-open`, title: 'LB Open' }) } })
    expect(r.enlaces.anotar).toBeUndefined()
  })

  it('torneo suelto: la ficha del torneo, nunca el link de la ronda', () => {
    const r = loQueComparteElScorer('ABC', RYDER, null, { unCelularPorEquipo: true })
    expect(r.de).toBe('torneo')
    expect(r.enlaces).toEqual({ seguir: expect.objectContaining({ url: `${SITE_URL}/torneo/lb-open-ryder` }) })
  })

  it('lee el evento en segundo plano: mientras, la ficha del torneo; leído, la portada', async () => {
    leer.evento.mockResolvedValue(eventoLeido())
    const { result } = renderHook(() => useCompartirDelScorer('ABC', RYDER, { unCelularPorEquipo: false }))
    expect(result.current.enlaces.seguir.url).toBe(`${SITE_URL}/torneo/lb-open-ryder`)
    await waitFor(() => expect(result.current.enlaces.seguir.url).toBe(`${SITE_URL}/evento/lb-open`))
    expect(leer.evento).toHaveBeenCalledWith(expect.anything(), 't-ryder')
  })

  it('portada del evento aún cerrada: la ficha del torneo', async () => {
    leer.evento.mockResolvedValue(eventoLeido({ status: 'draft' }))
    const { result } = renderHook(() => useCompartirDelScorer('ABC', RYDER, { unCelularPorEquipo: false }))
    await waitFor(() => expect(leer.evento).toHaveBeenCalled())
    await act(async () => { await Promise.resolve() })
    expect(result.current.enlaces.seguir.url).toBe(`${SITE_URL}/torneo/lb-open-ryder`)
  })

  it('sin señal no se reporta; un error de la base sí, y en los dos casos comparte la ficha', async () => {
    leer.evento.mockRejectedValue(new TiempoAgotadoError(8000))
    const a = renderHook(() => useCompartirDelScorer('ABC', RYDER, { unCelularPorEquipo: false }))
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(leer.error).not.toHaveBeenCalled()
    expect(a.result.current.enlaces.seguir.url).toBe(`${SITE_URL}/torneo/lb-open-ryder`)

    leer.evento.mockRejectedValue(new Error('permission denied'))
    const b = renderHook(() => useCompartirDelScorer('ABC', { ...RYDER, torneoId: 't-2' }, { unCelularPorEquipo: false }))
    await waitFor(() => expect(leer.error).toHaveBeenCalledTimes(1))
    expect(b.result.current.enlaces.seguir.url).toBe(`${SITE_URL}/torneo/lb-open-ryder`)
  })
})
