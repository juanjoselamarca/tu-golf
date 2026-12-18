import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const mockValidar = vi.fn()
vi.mock('./tee-del-inscrito', () => ({ validarTeeDelTorneo: (...a: unknown[]) => mockValidar(...a) }))
const mockAlinear = vi.fn()
vi.mock('./tabla-si-del-match', () => ({ alinearTeeYRefijarDelInscrito: (...a: unknown[]) => mockAlinear(...a) }))

import { confirmarTeesDelTorneo } from './confirmar-tees'

type Upd = { update: unknown; in: Array<[string, unknown]>; eq: Array<[string, unknown]>; is: Array<[string, unknown]> }
/** Cliente falso: cada UPDATE devuelve las filas que le pasan `filtrar` (simula `.is('tee_id', null)`). */
function cliente(responder: (u: Upd) => { data: unknown; error: unknown }) {
  const updates: Upd[] = []
  const svc = {
    from: () => {
      const u: Upd = { update: undefined, in: [], eq: [], is: [] }
      const q: Record<string, unknown> = {}
      q.update = (v: unknown) => { u.update = v; updates.push(u); return q }
      q.in = (c: string, v: unknown) => { u.in.push([c, v]); return q }
      q.eq = (c: string, v: unknown) => { u.eq.push([c, v]); return q }
      q.is = (c: string, v: unknown) => { u.is.push([c, v]); return q }
      q.select = () => q
      q.then = (r: (v: unknown) => unknown) => Promise.resolve(responder(u)).then(r)
      return q
    },
  }
  return { svc: svc as never, updates }
}
const todas = (u: Upd) => ({ data: (u.in[0][1] as string[]).map((id) => ({ id })), error: null })
const T = { id: 't1', course_id: 'cancha' }
const lista = [
  { playerId: 'p1', teeId: 'azul' }, { playerId: 'p2', teeId: 'blanco' }, { playerId: 'p3', teeId: 'azul' },
]

describe('confirmarTeesDelTorneo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockValidar.mockResolvedValue('ok')
    mockAlinear.mockResolvedValue('ok')
  })

  it('valida cada tee una vez y escribe un UPDATE por tee, solo a inscritos del torneo que siguen sin tee propio', async () => {
    const { svc, updates } = cliente(todas)
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'ok', confirmados: ['p1', 'p3', 'p2'], tablaDeSi: 'ok' })
    expect(mockValidar.mock.calls.map((c) => c[2]).sort()).toEqual(['azul', 'blanco'])
    expect(mockValidar).toHaveBeenCalledWith(svc, 'cancha', 'azul')
    expect(updates).toHaveLength(2)
    expect(updates[0]).toMatchObject({ update: { tee_id: 'azul' }, in: [['id', ['p1', 'p3']]], eq: [['tournament_id', 't1']], is: [['tee_id', null]] })
    expect(updates[1]).toMatchObject({ update: { tee_id: 'blanco' }, in: [['id', ['p2']]] })
    expect(mockAlinear.mock.calls.map((c) => c[1]).sort()).toEqual(['p1', 'p2', 'p3'])
  })

  it('un tee que no es de la cancha: no escribe nada', async () => {
    mockValidar.mockImplementation(async (_s: unknown, _c: unknown, tee: string) => (tee === 'blanco' ? 'otra_cancha' : 'ok'))
    const { svc, updates } = cliente(todas)
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'tee_ajeno' })
    expect(updates).toHaveLength(0)
    mockValidar.mockResolvedValue('no_existe')
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'tee_ajeno' })
  })

  it('no se pudo validar (lectura caída): error, sin escribir', async () => {
    mockValidar.mockRejectedValue(new Error('caída'))
    const { svc, updates } = cliente(todas)
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'error' })
    expect(updates).toHaveLength(0)
  })

  it('a uno le eligieron tee a mano entre medio: no se pisa, y no cuenta como confirmado', async () => {
    const { svc } = cliente((u) => ({ data: (u.in[0][1] as string[]).filter((id) => id !== 'p3').map((id) => ({ id })), error: null }))
    const r = await confirmarTeesDelTorneo(svc, T, lista)
    expect(r).toEqual({ estado: 'ok', confirmados: ['p1', 'p2'], tablaDeSi: 'ok' })
    expect(mockAlinear.mock.calls.map((c) => c[1])).not.toContain('p3')
  })

  it('falla un UPDATE: error (lo ya guardado queda; reintentar es idempotente)', async () => {
    const { svc } = cliente((u) => (u.update && (u.update as { tee_id: string }).tee_id === 'blanco' ? { data: null, error: { message: 'x' } } : todas(u)))
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'error' })
  })

  it('una tarjeta no se alcanzó a re-fijar: ok con el aviso pendiente', async () => {
    mockAlinear.mockImplementation(async (_s: unknown, id: string) => (id === 'p2' ? 'pendiente' : 'ok'))
    const { svc } = cliente(todas)
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toMatchObject({ estado: 'ok', tablaDeSi: 'pendiente' })
  })
})
