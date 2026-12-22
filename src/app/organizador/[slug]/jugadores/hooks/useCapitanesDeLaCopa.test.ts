// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { ERROR_AL_LEER_CAPITANES, useCapitanesDeLaCopa } from './useCapitanesDeLaCopa'

type Equipo = { id: string; nombre: string; capitanId: string | null; jugadores: Array<{ id: string; nombre: string }> }
let servidor: { equipos: Equipo[]; disponible: boolean }
let respuestaPatch: { status: number; body: unknown }
let getFalla: boolean
const patches: unknown[] = []

beforeEach(() => {
  servidor = {
    disponible: true,
    equipos: [
      { id: 'j', nombre: 'Junior', capitanId: null, jugadores: [{ id: 'p1', nombre: 'Ana' }] },
      { id: 's', nombre: 'Senior', capitanId: 'p2', jugadores: [{ id: 'p2', nombre: 'Beto' }, { id: 'p3', nombre: 'Caro' }] },
    ],
  }
  respuestaPatch = { status: 200, body: { ok: true } }
  getFalla = false
  patches.length = 0
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      const cuerpo = JSON.parse(String(init.body)) as { categoriaId: string; playerId: string | null }
      patches.push(cuerpo)
      if (respuestaPatch.status === 200) {
        servidor.equipos = servidor.equipos.map((e) => (e.id === cuerpo.categoriaId ? { ...e, capitanId: cuerpo.playerId } : e))
      }
      return { ok: respuestaPatch.status === 200, status: respuestaPatch.status, json: async () => respuestaPatch.body } as Response
    }
    if (getFalla) return { ok: false, status: 500, json: async () => ({}) } as Response
    return { ok: true, status: 200, json: async () => structuredClone(servidor) } as Response
  }))
})
afterEach(() => vi.unstubAllGlobals())

async function montar() {
  const r = renderHook(() => useCapitanesDeLaCopa('lb-open', 'k'))
  await waitFor(() => expect(r.result.current.cargando).toBe(false))
  return r
}

describe('useCapitanesDeLaCopa', () => {
  it('lee los equipos con su capitán', async () => {
    const { result } = await montar()
    expect(result.current.equipos.map((e) => e.capitanId)).toEqual([null, 'p2'])
    expect(result.current.disponible).toBe(true)
  })

  it('designar: un PATCH del equipo y queda designado', async () => {
    const { result } = await montar()
    await act(async () => { result.current.designar('j', 'p1') })
    await waitFor(() => expect(result.current.guardando).toBe(false))
    expect(patches).toEqual([{ categoriaId: 'j', playerId: 'p1' }])
    expect(result.current.equipos[0].capitanId).toBe('p1')
  })

  it('cambiar al mismo no escribe; quitar manda null', async () => {
    const { result } = await montar()
    await act(async () => { result.current.designar('s', 'p2') })
    expect(patches).toEqual([])
    await act(async () => { result.current.designar('s', null) })
    await waitFor(() => expect(result.current.equipos[1].capitanId).toBeNull())
    expect(patches).toEqual([{ categoriaId: 's', playerId: null }])
  })

  it('rechazo del servidor: vuelve al capitán anterior con el mensaje', async () => {
    respuestaPatch = { status: 409, body: { error: 'Ese jugador ya no está en el equipo. Recarga la página.' } }
    const { result } = await montar()
    await act(async () => { result.current.designar('s', 'p3') })
    await waitFor(() => expect(result.current.guardando).toBe(false))
    expect(result.current.equipos[1].capitanId).toBe('p2')
    expect(result.current.error).toBe('Ese jugador ya no está en el equipo. Recarga la página.')
  })

  it('sin la migración no se puede designar', async () => {
    servidor.disponible = false
    const { result } = await montar()
    await act(async () => { result.current.designar('j', 'p1') })
    expect(patches).toEqual([])
  })

  it('falla al leer: error y reintentar lo recupera', async () => {
    getFalla = true
    const { result } = await montar()
    expect(result.current.error).toBe(ERROR_AL_LEER_CAPITANES)
    getFalla = false
    await act(async () => { result.current.reintentar() })
    await waitFor(() => expect(result.current.equipos).toHaveLength(2))
    expect(result.current.error).toBeNull()
  })
})
