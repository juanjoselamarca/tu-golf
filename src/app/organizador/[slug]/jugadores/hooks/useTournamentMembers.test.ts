// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const showError = vi.fn()
const showSuccess = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError, showSuccess }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useTournamentMembers } from './useTournamentMembers'

const DUENO = { userId: 'o', name: 'Juanjo', email: null, role: 'owner' }
const MAX = { userId: 'm', name: 'Max', email: null, role: 'admin' }

let lista: typeof DUENO[]
let respuestas: Record<string, { status: number; body: unknown }>
const llamadas: string[] = []

beforeEach(() => {
  showError.mockClear(); showSuccess.mockClear(); llamadas.length = 0
  lista = [DUENO]
  respuestas = {}
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const clave = `${init?.method ?? 'GET'} ${url}`
    llamadas.push(clave)
    const r = respuestas[clave] ?? { status: 200, body: { members: lista, canManage: true } }
    return { ok: r.status < 400, status: r.status, json: async () => r.body } as Response
  }))
})
afterEach(() => vi.unstubAllGlobals())

const montar = async () => {
  const h = renderHook(() => useTournamentMembers('copa'))
  await waitFor(() => expect(h.result.current.estado).not.toBe('cargando'))
  return h
}

describe('useTournamentMembers', () => {
  it('carga los organizadores y si quien mira los administra', async () => {
    const { result } = await montar()
    expect(result.current.estado).toBe('listo')
    expect(result.current.members).toEqual([DUENO])
    expect(result.current.canManage).toBe(true)
  })

  it('con 403 la fila se oculta (quien mira no ve los organizadores)', async () => {
    respuestas['GET /api/torneos/copa/members'] = { status: 403, body: { error: 'forbidden' } }
    expect((await montar()).result.current.estado).toBe('oculto')
  })

  it('un error de lectura queda en error y reintentar vuelve a leer', async () => {
    respuestas['GET /api/torneos/copa/members'] = { status: 500, body: {} }
    const { result } = await montar()
    expect(result.current.estado).toBe('error')
    delete respuestas['GET /api/torneos/copa/members']
    await act(async () => { await result.current.reintentar() })
    expect(result.current.estado).toBe('listo')
  })

  it('agregar hace POST con el id y relee la lista', async () => {
    const { result } = await montar()
    let ok = false
    await act(async () => {
      lista = [DUENO, MAX]
      ok = await result.current.agregar({ id: 'm', name: 'Max' })
    })
    expect(ok).toBe(true)
    expect(llamadas).toContain('POST /api/torneos/copa/members')
    expect(result.current.members).toEqual([DUENO, MAX])
    expect(showSuccess).toHaveBeenCalledWith('Max: ahora organiza el torneo')
  })

  it('quitar hace DELETE del miembro; un rechazo muestra el mensaje del servidor y no relee', async () => {
    lista = [DUENO, MAX]
    const { result } = await montar()
    respuestas['DELETE /api/torneos/copa/members/m'] = { status: 403, body: { message: 'No tienes permiso para cambiar los organizadores.' } }
    let ok = true
    await act(async () => { ok = await result.current.quitar(MAX) })
    expect(ok).toBe(false)
    expect(showError).toHaveBeenCalledWith('No se pudo guardar', 'No tienes permiso para cambiar los organizadores.')
    expect(llamadas.filter((l) => l.startsWith('GET'))).toHaveLength(1)
    expect(result.current.ocupado).toBeNull()
  })
})
