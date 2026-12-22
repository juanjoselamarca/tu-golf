import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
const guardar = vi.fn()
vi.mock('@/lib/data/tournaments/editar-torneo', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/editar-torneo')>()),
  guardarHoyosDelTorneo: (...a: unknown[]) => guardar(...a),
}))

import { useHoyosDelTorneo } from './useHoyosDelTorneo'
import { MOTIVO_FIJO_POR_TARJETAS } from '@/golf/torneo/edicion-del-torneo'
import type { Tournament } from '../types'

const ryder = { id: 't', name: 'Ryder', slug: 'r', course_id: 'c', status: 'draft', format: 'match_play', hole_count: 9, hoyo_inicio: 1 } as Tournament

describe('useHoyosDelTorneo', () => {
  beforeEach(() => { refresh.mockReset(); guardar.mockReset() })

  it('match play ofrece 18 y 1-9, y marca lo guardado', () => {
    const { result } = renderHook(() => useHoyosDelTorneo(ryder, 'draft', []))
    expect(result.current.opciones.map((o) => o.label)).toEqual(['18 hoyos', 'Front 9 · Out'])
    expect(result.current.actual.label).toBe('Front 9 · Out')
    expect(result.current.bloqueado).toBe(false)
  })

  it('elegir guarda los hoyos con el formato real y refresca', async () => {
    guardar.mockResolvedValue('ok')
    const { result } = renderHook(() => useHoyosDelTorneo(ryder, 'draft', []))
    await act(() => result.current.elegir(result.current.opciones[0]))
    expect(guardar).toHaveBeenCalledWith({}, 't', { holeCount: 18, hoyoInicio: 1, format: 'match_play' })
    expect(result.current.actual.label).toBe('18 hoyos')
    expect(refresh).toHaveBeenCalled()
  })

  it('si la base lo rechaza, vuelve a lo guardado y avisa', async () => {
    guardar.mockResolvedValue('rechazado')
    const { result } = renderHook(() => useHoyosDelTorneo(ryder, 'draft', []))
    await act(() => result.current.elegir(result.current.opciones[0]))
    expect(result.current.actual.label).toBe('Front 9 · Out')
    expect(result.current.error).toMatch(/No pudimos/)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('con golpes anotados dice por qué, sin invitar a reintentar', async () => {
    guardar.mockResolvedValue('con-golpes')
    const { result } = renderHook(() => useHoyosDelTorneo(ryder, 'draft', []))
    await act(() => result.current.elegir(result.current.opciones[0]))
    expect(result.current.error).toBe('Ya hay golpes anotados: los hoyos no se pueden cambiar.')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('fuera de borrador queda fijo y no guarda', async () => {
    const { result } = renderHook(() => useHoyosDelTorneo(ryder, 'open', []))
    expect(result.current.bloqueado).toBe(true)
    await act(() => result.current.elegir(result.current.opciones[0]))
    expect(guardar).not.toHaveBeenCalled()
  })

  it('fuera de borrador el motivo es volver a borrador', () => {
    const { result } = renderHook(() => useHoyosDelTorneo(ryder, 'open', []))
    expect(result.current.motivo).toBe('Para cambiar los hoyos, vuelve el torneo a borrador.')
  })

  it('en borrador con una tarjeta colgada de un inicio que falló: fijo, con el motivo de las tarjetas', async () => {
    const { result } = renderHook(() => useHoyosDelTorneo(ryder, 'draft', [{ ronda_libre_id: 'r1' }]))
    expect(result.current.bloqueado).toBe(true)
    expect(result.current.motivo).toBe(MOTIVO_FIJO_POR_TARJETAS)
    await act(() => result.current.elegir(result.current.opciones[0]))
    expect(guardar).not.toHaveBeenCalled()
  })

  it('mientras se leen los grupos queda fijo sin motivo; si la lectura falló, pide recargar', () => {
    expect(renderHook(() => useHoyosDelTorneo(ryder, 'draft', 'cargando')).result.current).toMatchObject({ bloqueado: true, motivo: null })
    expect(renderHook(() => useHoyosDelTorneo(ryder, 'draft', null)).result.current.motivo).toMatch(/Recarga la página/)
  })

  it('si el servidor encuentra tarjetas armadas, lo dice sin invitar a reintentar', async () => {
    guardar.mockResolvedValue('con-tarjetas')
    const { result } = renderHook(() => useHoyosDelTorneo(ryder, 'draft', []))
    await act(() => result.current.elegir(result.current.opciones[0]))
    expect(result.current.error).toBe(MOTIVO_FIJO_POR_TARJETAS)
  })

  it('el scramble del Padre-Hijo ofrece 10-18', () => {
    const ph = { ...ryder, format: 'scramble', hoyo_inicio: 10 } as Tournament
    const { result } = renderHook(() => useHoyosDelTorneo(ph, 'draft', []))
    expect(result.current.opciones.map((o) => o.label)).toContain('Back 9 · In')
    expect(result.current.actual.label).toBe('Back 9 · In')
  })
})
