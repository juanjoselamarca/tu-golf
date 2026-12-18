import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const mockValidar = vi.fn()
vi.mock('./tee-del-inscrito', () => ({ validarTeeDelTorneo: (...a: unknown[]) => mockValidar(...a) }))
const mockAlinear = vi.fn()
vi.mock('./tabla-si-del-match', () => ({ alinearTeeYRefijarDelInscrito: (...a: unknown[]) => mockAlinear(...a) }))

import { confirmarTeesDelTorneo } from './confirmar-tees'
import type { TeeAConfirmar } from '@/golf/courses/tee-sugerido'

type Upd = { update: unknown; in: Array<[string, unknown]>; eq: Array<[string, unknown]>; is: Array<[string, unknown]> }
type Fila = { id: string; tee_id: string | null }
/**
 * Cliente falso con una tabla `players` en memoria: cada UPDATE la modifica (respetando `.is('tee_id', null)`) salvo
 * que `fallar(u)` diga que falla; la lectura final (`select('id, tee_id')` sin update) devuelve las filas pedidas.
 */
function cliente(inicial: Record<string, string | null>, { fallar = (_u: Upd): boolean => false, lecturaFalla = false } = {}) {
  const tabla = new Map(Object.entries(inicial))
  const updates: Upd[] = []
  const lecturas: Upd[] = []
  const svc = {
    from: () => {
      const u: Upd = { update: undefined, in: [], eq: [], is: [] }
      const q: Record<string, unknown> = {}
      q.update = (v: unknown) => { u.update = v; updates.push(u); return q }
      q.in = (c: string, v: unknown) => { u.in.push([c, v]); return q }
      q.eq = (c: string, v: unknown) => { u.eq.push([c, v]); return q }
      q.is = (c: string, v: unknown) => { u.is.push([c, v]); return q }
      q.select = () => q
      q.then = (r: (v: unknown) => unknown) => {
        const ids = u.in[0][1] as string[]
        if (u.update === undefined) {
          lecturas.push(u)
          if (lecturaFalla) return Promise.resolve({ data: null, error: { message: 'x' } }).then(r)
          const data: Fila[] = ids.filter((id) => tabla.has(id)).map((id) => ({ id, tee_id: tabla.get(id) ?? null }))
          return Promise.resolve({ data, error: null }).then(r)
        }
        if (fallar(u)) return Promise.resolve({ data: null, error: { message: 'x' } }).then(r)
        const tee = (u.update as { tee_id: string }).tee_id
        const escritos = ids.filter((id) => tabla.has(id) && tabla.get(id) === null)
        for (const id of escritos) tabla.set(id, tee)
        return Promise.resolve({ data: escritos.map((id) => ({ id })), error: null }).then(r)
      }
      return q
    },
  }
  return { svc: svc as never, updates, lecturas }
}
const T = { id: 't1', course_id: 'cancha' }
const lista = [
  { playerId: 'p1', teeId: 'azul' }, { playerId: 'p2', teeId: 'blanco' }, { playerId: 'p3', teeId: 'azul' },
]
const sinTee = { p1: null, p2: null, p3: null }
const porJugador = (tees: Array<{ playerId: string; teeId: string }>) => [...tees].sort((a, b) => a.playerId.localeCompare(b.playerId))

describe('confirmarTeesDelTorneo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockValidar.mockResolvedValue('ok')
    mockAlinear.mockResolvedValue('ok')
  })

  it('valida cada tee una vez y escribe un UPDATE por tee, solo a inscritos del torneo que siguen sin tee propio', async () => {
    const { svc, updates, lecturas } = cliente(sinTee)
    const r = await confirmarTeesDelTorneo(svc, T, lista)
    expect(r).toMatchObject({ estado: 'ok', tablaDeSi: 'ok' })
    expect(porJugador((r as { tees: TeeAConfirmar[] }).tees)).toEqual(lista)
    expect(mockValidar.mock.calls.map((c) => c[2]).sort()).toEqual(['azul', 'blanco'])
    expect(mockValidar).toHaveBeenCalledWith(svc, expect.objectContaining({ course_id: 'cancha' }), 'azul')
    expect(updates).toHaveLength(2)
    expect(updates[0]).toMatchObject({ update: { tee_id: 'azul' }, in: [['id', ['p1', 'p3']]], eq: [['tournament_id', 't1']], is: [['tee_id', null]] })
    expect(updates[1]).toMatchObject({ update: { tee_id: 'blanco' }, in: [['id', ['p2']]] })
    expect(lecturas[0]).toMatchObject({ in: [['id', ['p1', 'p2', 'p3']]], eq: [['tournament_id', 't1']] })
    expect(mockAlinear.mock.calls.map((c) => c[1]).sort()).toEqual(['p1', 'p2', 'p3'])
  })

  it('un tee que no es de la cancha: no escribe nada', async () => {
    mockValidar.mockImplementation(async (_s: unknown, _c: unknown, tee: string) => (tee === 'blanco' ? 'otra_cancha' : 'ok'))
    const { svc, updates } = cliente(sinTee)
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'tee_invalido', motivo: 'otra_cancha' })
    expect(updates).toHaveLength(0)
    mockValidar.mockResolvedValue('no_existe')
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'tee_invalido', motivo: 'no_existe' })
    mockValidar.mockResolvedValue('sin_rating')
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'tee_invalido', motivo: 'sin_rating' })
    expect(updates).toHaveLength(0)
  })

  it('no se pudo validar (lectura caída): error, sin escribir', async () => {
    mockValidar.mockRejectedValue(new Error('caída'))
    const { svc, updates } = cliente(sinTee)
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toEqual({ estado: 'error' })
    expect(updates).toHaveLength(0)
  })

  it('otro organizador ya le eligió negras a p3: no se pisa y se devuelve su tee real (el botón no queda pegado)', async () => {
    const { svc } = cliente({ ...sinTee, p3: 'negras' })
    const r = await confirmarTeesDelTorneo(svc, T, lista)
    expect(r).toMatchObject({ estado: 'ok' })
    expect(porJugador((r as { tees: TeeAConfirmar[] }).tees)).toEqual([
      { playerId: 'p1', teeId: 'azul' }, { playerId: 'p2', teeId: 'blanco' }, { playerId: 'p3', teeId: 'negras' },
    ])
    expect(mockAlinear.mock.calls.map((c) => c[1])).not.toContain('p3')
  })

  it('falla el UPDATE del blanco tras guardar el azul: parcial con lo que quedó escrito, y esas tarjetas se re-fijan', async () => {
    const { svc } = cliente(sinTee, { fallar: (u) => (u.update as { tee_id: string }).tee_id === 'blanco' })
    const r = await confirmarTeesDelTorneo(svc, T, lista)
    expect(r).toMatchObject({ estado: 'parcial', tablaDeSi: 'ok' })
    expect(porJugador((r as { tees: TeeAConfirmar[] }).tees)).toEqual([{ playerId: 'p1', teeId: 'azul' }, { playerId: 'p3', teeId: 'azul' }])
    expect(mockAlinear.mock.calls.map((c) => c[1]).sort()).toEqual(['p1', 'p3'])
  })

  it('falla el primer UPDATE: parcial vacío (nada quedó escrito)', async () => {
    const { svc } = cliente(sinTee, { fallar: () => true })
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toMatchObject({ estado: 'parcial', tees: [] })
    expect(mockAlinear).not.toHaveBeenCalled()
  })

  it('no se puede releer al final: devuelve lo que este UPDATE escribió (y lo registra)', async () => {
    const { svc } = cliente({ ...sinTee, p3: 'negras' }, { lecturaFalla: true })
    const r = await confirmarTeesDelTorneo(svc, T, lista)
    expect(porJugador((r as { tees: TeeAConfirmar[] }).tees)).toEqual([{ playerId: 'p1', teeId: 'azul' }, { playerId: 'p2', teeId: 'blanco' }])
    const { captureError } = await import('@/lib/error-tracking')
    expect(captureError).toHaveBeenCalled()
  })

  it('una tarjeta no se alcanzó a re-fijar: ok con el aviso pendiente', async () => {
    mockAlinear.mockImplementation(async (_s: unknown, id: string) => (id === 'p2' ? 'pendiente' : 'ok'))
    const { svc } = cliente(sinTee)
    expect(await confirmarTeesDelTorneo(svc, T, lista)).toMatchObject({ estado: 'ok', tablaDeSi: 'pendiente' })
  })
})
