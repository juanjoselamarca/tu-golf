import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useState } from 'react'

const showError = vi.fn()
const showWarning = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError, showWarning }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useCategoriaDeInscrito } from './useCategoriaDeInscrito'
import type { Category, Player } from '../types'

const CATS: Category[] = [
  { id: 'cj', name: 'Junior', handicap_min: null, handicap_max: null },
  { id: 'cs', name: 'Senior', handicap_min: null, handicap_max: null },
]
const SIN_LADO: Player = { id: 'p1', handicap_at_registration: 10, status: 'approved', category_id: null, profiles: null, categories: null, player_name: 'Ana' }

const BETO: Player = { ...SIN_LADO, id: 'p2', player_name: 'Beto' }

function montar(tournamentStatus = 'open') {
  return renderHook(() => {
    const [players, setPlayers] = useState<Player[]>([SIN_LADO, BETO])
    return { players, ...useCategoriaDeInscrito({ slug: 'lb-open', categories: CATS, setPlayers, tournamentStatus }) }
  })
}

describe('useCategoriaDeInscrito', () => {
  beforeEach(() => { vi.restoreAllMocks(); showError.mockClear(); showWarning.mockClear() })

  it('asigna el lado: la tabla cambia y se manda a la API del jugador', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], 'cs') })
    expect(result.current.players[0]).toMatchObject({ category_id: 'cs', categories: { name: 'Senior' } })
    expect(fetchMock).toHaveBeenCalledWith('/api/torneos/lb-open/players/p1/categoria', expect.objectContaining({ method: 'PUT', body: '{"category_id":"cs"}' }))
    expect(result.current.guardandoIds.size).toBe(0)
    expect(showError).not.toHaveBeenCalled()
  })

  it('su tee confirmado era el del equipo anterior: queda sin tee propio (vuelve a sugerido); el otro no se toca', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true,"teeVuelveASugerido":true}', { status: 200 }))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria({ ...result.current.players[0], tee_id: 'azul' }, 'cs') })
    expect(result.current.players[0].tee_id).toBeNull()
    expect(result.current.players[1]).toEqual(BETO)
  })

  it('en juego el servidor le fijó el tee que jugaba: queda confirmado con ese tee; el otro no se toca', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true,"teeFijado":"azul-m"}', { status: 200 }))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], 'cs') })
    expect(result.current.players[0].tee_id).toBe('azul-m')
    expect(result.current.players[1]).toEqual(BETO)
  })

  it('el servidor no la guarda: vuelve a la de antes y avisa con su mensaje', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"error":"Esa categoría no es de este torneo"}', { status: 409 }))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], 'cj') })
    expect(result.current.players[0]).toMatchObject({ category_id: null, categories: null })
    expect(showError).toHaveBeenCalledWith('No se guardó la categoría', 'Esa categoría no es de este torneo')
  })

  it('sin señal (cualquier navegador): vuelve atrás y lo dice en simple', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Load failed'))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], 'cj') })
    expect(result.current.players[0].category_id).toBeNull()
    expect(showError).toHaveBeenCalledWith('No se guardó la categoría', 'Sin conexión. Revisa la señal e intenta de nuevo.')
  })

  it('la misma categoría que ya tiene: no llama a la API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], null) })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('dos jugadores seguidos sin esperar: se guardan los dos', async () => {
    let soltar: (r: Response) => void = () => {}
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => new Promise<Response>((r) => { soltar = r }))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }))
    const { result } = montar()
    let primero: Promise<void> = Promise.resolve()
    act(() => { primero = result.current.cambiarCategoria(result.current.players[0], 'cj') })
    expect(result.current.guardandoIds.has('p1')).toBe(true)
    await act(async () => { await result.current.cambiarCategoria(result.current.players[1], 'cs') })
    await act(async () => { soltar(new Response('{"ok":true}', { status: 200 })); await primero })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.current.players.map((p) => p.category_id)).toEqual(['cj', 'cs'])
  })

  it('tarjeta sin ajustar dos veces: queda guardada, reintentó una vez y avisa', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{"ok":true,"tablaDeSi":"pendiente"}', { status: 200 }))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], 'cj') })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.current.players[0].category_id).toBe('cj')
    expect(showWarning).toHaveBeenCalledWith('Categoría guardada, falta su tarjeta', expect.any(String))
  })

  it('tarjeta sin ajustar y el reintento la ajusta: sin aviso', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('{"ok":true,"tablaDeSi":"pendiente"}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], 'cj') })
    expect(result.current.players[0].category_id).toBe('cj')
    expect(showWarning).not.toHaveBeenCalled()
  })

  it('en juego y confirma: guarda', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    const { result } = montar('active')
    let cambio: Promise<void> = Promise.resolve()
    act(() => { cambio = result.current.cambiarCategoria(result.current.players[0], 'cj') })
    expect(result.current.confirmModalProps.isOpen).toBe(true)
    await act(async () => { result.current.confirmModalProps.onConfirm(); await cambio })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.current.players[0].category_id).toBe('cj')
  })

  it('en juego pide confirmar; si cancela no llama a la API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const { result } = montar('in_progress')
    let cambio: Promise<void> = Promise.resolve()
    act(() => { cambio = result.current.cambiarCategoria(result.current.players[0], 'cj') })
    expect(result.current.confirmModalProps.isOpen).toBe(true)
    await act(async () => { result.current.confirmModalProps.onCancel(); await cambio })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.current.players[0].category_id).toBeNull()
  })

})
