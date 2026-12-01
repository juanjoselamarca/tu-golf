// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useValorEnCopa } from './useValorEnCopa'

type Match = { id: string; nombre: string; valor: number; capitanes: boolean }
let servidor: { matches: Match[]; disponible: boolean; bloqueado: boolean }
let respuestaPatch: { status: number; body: unknown }
const patches: unknown[] = []

const seis = (): Match[] => Array.from({ length: 6 }, (_, i) => ({ id: `g${i + 1}`, nombre: `Match ${i + 1}`, valor: 1, capitanes: false }))

beforeEach(() => {
  servidor = { matches: seis(), disponible: true, bloqueado: false }
  respuestaPatch = { status: 200, body: { ok: true } }
  patches.length = 0
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      const cuerpo = JSON.parse(String(init.body))
      patches.push(cuerpo)
      if (respuestaPatch.status === 200) {
        servidor.matches = cuerpo.restablecer
          ? servidor.matches.map((m) => ({ ...m, valor: 1, capitanes: false }))
          : servidor.matches.map((m) => (m.id === cuerpo.grupoId ? { ...m, valor: cuerpo.valor, capitanes: cuerpo.capitanes } : m))
      }
      return { ok: respuestaPatch.status === 200, status: respuestaPatch.status, json: async () => respuestaPatch.body } as Response
    }
    return { ok: true, status: 200, json: async () => structuredClone(servidor) } as Response
  }))
})
afterEach(() => vi.unstubAllGlobals())

async function montar() {
  const r = renderHook(() => useValorEnCopa('lb-open', 'g1'))
  await waitFor(() => expect(r.result.current.cargando).toBe(false))
  return r
}

describe('useValorEnCopa', () => {
  it('todo a 1: apagado, copa a 6 y gana con 3½', async () => {
    const { result } = await montar()
    expect(result.current.encendido).toBe(false)
    expect(result.current.puntosEnJuego).toBe(6)
  })

  it('el estado se deriva: un match a 2 en el servidor lo muestra prendido', async () => {
    servidor.matches[0] = { ...servidor.matches[0], valor: 2 }
    const { result } = await montar()
    expect(result.current.encendido).toBe(true)
    expect(result.current.puntosEnJuego).toBe(7)
  })

  it('prender, poner el de capitanes a 2 con la marca: dos PATCH de ese match', async () => {
    const { result } = await montar()
    act(() => result.current.alternar())
    expect(result.current.encendido).toBe(true)
    await act(async () => { result.current.cambiarValor('g6', 2) })
    await waitFor(() => expect(result.current.guardando).toBe(false))
    await act(async () => { result.current.alternarCapitanes('g6') })
    await waitFor(() => expect(result.current.matches[5]).toMatchObject({ valor: 2, capitanes: true }))
    expect(patches).toEqual([{ grupoId: 'g6', valor: 2, capitanes: false }, { grupoId: 'g6', valor: 2, capitanes: true }])
    expect(result.current.puntosEnJuego).toBe(7)
  })

  it('apagar con algo cambiado pide confirmar; al confirmar, UN restablecer', async () => {
    servidor.matches[0] = { ...servidor.matches[0], valor: 2, capitanes: true }
    const { result } = await montar()
    act(() => result.current.alternar())
    expect(result.current.confirmModalProps.isOpen).toBe(true)
    expect(patches).toEqual([])
    await act(async () => { result.current.confirmModalProps.onConfirm() })
    await waitFor(() => expect(result.current.encendido).toBe(false))
    expect(patches).toEqual([{ restablecer: true }])
  })

  it('apagar con todo a 1 no pregunta ni escribe', async () => {
    const { result } = await montar()
    act(() => result.current.alternar())
    act(() => result.current.alternar())
    expect(result.current.encendido).toBe(false)
    expect(result.current.confirmModalProps.isOpen).toBe(false)
    expect(patches).toEqual([])
  })

  it('bloqueado: ningún control escribe', async () => {
    servidor = { ...servidor, bloqueado: true }
    const { result } = await montar()
    act(() => result.current.alternar())
    await act(async () => { result.current.cambiarValor('g1', 3) })
    expect(result.current.encendido).toBe(false)
    expect(patches).toEqual([])
  })

  it('el servidor rechaza (otro anotó el primer hoyo): vuelve el valor anterior y queda bloqueado, sin repetirlo como error', async () => {
    const { result } = await montar()
    act(() => result.current.alternar())
    respuestaPatch = { status: 409, body: { error: 'La copa ya empezó: el puntaje quedó fijo.' } }
    servidor.bloqueado = true
    await act(async () => { result.current.cambiarValor('g1', 2) })
    await waitFor(() => expect(result.current.bloqueado).toBe(true))
    expect(result.current.matches[0].valor).toBe(1)
    expect(result.current.error).toBeNull()
  })
})

describe('useValorEnCopa: error al leer (Fable G v1 P2-1)', () => {
  it('PATCH 200 y la relectura falla: error de lectura con los matches en pantalla (Fable G v3 P2-1)', async () => {
    const { result } = await montar()
    const fetchOk = globalThis.fetch as unknown as (u: string, i?: RequestInit) => Promise<Response>
    vi.stubGlobal('fetch', vi.fn(async (u: string, i?: RequestInit) => (i?.method === 'PATCH'
      ? fetchOk(u, i)
      : ({ ok: false, status: 503, json: async () => ({}) } as Response))))
    act(() => { result.current.alternar() })
    await act(async () => { result.current.cambiarValor('g6', 2) })
    await waitFor(() => expect(result.current.errorDeLectura).toBe(true))
    expect(result.current.matches).toHaveLength(6)
    expect(result.current.error).toBe('No se pudo leer el puntaje de la copa.')
  })

  it('GET falla: error sin matches; reintentar relee y limpia el error', async () => {
    let falla = true
    vi.stubGlobal('fetch', vi.fn(async () => (falla
      ? ({ ok: false, status: 500, json: async () => ({}) } as Response)
      : ({ ok: true, status: 200, json: async () => structuredClone(servidor) } as Response))))
    const { result } = renderHook(() => useValorEnCopa('lb-open', 'g1'))
    await waitFor(() => expect(result.current.error).toBe('No se pudo leer el puntaje de la copa.'))
    expect(result.current.leyendo).toBe(false)
    expect(result.current.matches).toEqual([])
    falla = false
    await act(async () => { result.current.reintentar() })
    await waitFor(() => expect(result.current.matches).toHaveLength(6))
    expect(result.current.error).toBeNull()
  })

  it('reintentar: leyendo mientras la lectura está en curso (G v2 P2-3)', async () => {
    let soltar: (r: Response) => void = () => {}
    let primera = true
    vi.stubGlobal('fetch', vi.fn(() => {
      if (primera) { primera = false; return Promise.resolve({ ok: false, status: 500, json: async () => ({}) } as Response) }
      return new Promise<Response>((r) => { soltar = r })
    }))
    const { result } = renderHook(() => useValorEnCopa('lb-open', 'g1'))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.leyendo).toBe(false)
    act(() => { result.current.reintentar() })
    expect(result.current.leyendo).toBe(true)
    await act(async () => { soltar({ ok: true, status: 200, json: async () => structuredClone(servidor) } as Response) })
    await waitFor(() => expect(result.current.leyendo).toBe(false))
    expect(result.current.matches).toHaveLength(6)
  })
})
