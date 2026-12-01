import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useState } from 'react'

const showError = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useCategoriaDeInscrito } from './useCategoriaDeInscrito'
import type { Category, Player } from '../types'

const CATS: Category[] = [
  { id: 'cj', name: 'Junior', handicap_min: null, handicap_max: null },
  { id: 'cs', name: 'Senior', handicap_min: null, handicap_max: null },
]
const SIN_LADO: Player = { id: 'p1', handicap_at_registration: 10, status: 'approved', category_id: null, profiles: null, categories: null, player_name: 'Ana' }

function montar() {
  return renderHook(() => {
    const [players, setPlayers] = useState<Player[]>([SIN_LADO])
    return { players, ...useCategoriaDeInscrito({ slug: 'lb-open', categories: CATS, setPlayers }) }
  })
}

describe('useCategoriaDeInscrito', () => {
  beforeEach(() => { vi.restoreAllMocks(); showError.mockClear() })

  it('asigna el lado: la tabla cambia y se manda a la API del jugador', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], 'cs') })
    expect(result.current.players[0]).toMatchObject({ category_id: 'cs', categories: { name: 'Senior' } })
    expect(fetchMock).toHaveBeenCalledWith('/api/torneos/lb-open/players/p1/categoria', expect.objectContaining({ method: 'PUT', body: '{"category_id":"cs"}' }))
    expect(result.current.guardandoId).toBeNull()
    expect(showError).not.toHaveBeenCalled()
  })

  it('el servidor no la guarda: vuelve a la de antes y avisa con su mensaje', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"error":"Esa categoría no es de este torneo"}', { status: 409 }))
    const { result } = montar()
    await act(async () => { await result.current.cambiarCategoria(result.current.players[0], 'cj') })
    expect(result.current.players[0]).toMatchObject({ category_id: null, categories: null })
    expect(showError).toHaveBeenCalledWith('No se guardó la categoría', 'Esa categoría no es de este torneo')
  })

  it('sin señal: vuelve atrás y lo dice en simple', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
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
})
