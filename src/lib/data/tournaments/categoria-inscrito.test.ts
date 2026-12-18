import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const mockContexto = vi.fn()
vi.mock('./contexto-tees-del-torneo', () => ({ contextoTeesDelTorneo: (...a: unknown[]) => mockContexto(...a) }))

import { asignarCategoriaInscrito } from './categoria-inscrito'

type Resp = { data: unknown; error: unknown }
/** Cliente falso: registra filtros y el update; `lecturas[tabla]` es lo que devuelve cada maybeSingle, `actualizados` el update. */
function cliente({
  lecturas = {} as Record<string, Resp>,
  actualizados = { data: [{ id: 'p1' }], error: null } as Resp,
} = {}) {
  const base: Record<string, Resp> = {
    categories: { data: { id: 'c1', default_tee_color: 'Blanco', gender: null }, error: null },
    players: { data: { tee_id: null, genero: 'M', status: 'approved', categories: null }, error: null },
    tournaments: { data: { course_id: 'cancha', tees: null }, error: null },
    ...lecturas,
  }
  const llamadas: Array<{ tabla: string; update?: unknown; eq: Array<[string, unknown]> }> = []
  const svc = {
    from: (tabla: string) => {
      const ll = { tabla, eq: [] as Array<[string, unknown]>, update: undefined as unknown }
      llamadas.push(ll)
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.update = (v: unknown) => { ll.update = v; return q }
      q.eq = (c: string, v: unknown) => { ll.eq.push([c, v]); return q }
      q.maybeSingle = async () => base[tabla]
      q.then = (r: (v: unknown) => unknown) => Promise.resolve(actualizados).then(r)
      return q
    },
  }
  return { svc: svc as never, llamadas }
}

const tees: CourseTeeRow[] = [
  { id: 'azul-m', nombre: 'Azul', rating: 71.9, slope: 132, yardaje_total: 6573, genero: 'M' },
  { id: 'blanco-m', nombre: 'Blanco', rating: 69.9, slope: 125, yardaje_total: 5950, genero: 'M' },
  { id: 'negras-m', nombre: 'Negras', rating: 73.8, slope: 140, yardaje_total: 6810, genero: 'M' },
]
const update = (ll: ReturnType<typeof cliente>['llamadas']) => ll.find((l) => l.update !== undefined)

describe('asignarCategoriaInscrito', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockContexto.mockResolvedValue({ teesDelTorneo: null, courseTees: tees, cartaPorTee: new Map() })
  })

  it('categoría del torneo: escribe category_id acotado al jugador Y al torneo', async () => {
    const { svc, llamadas } = cliente()
    expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok')
    expect(llamadas[0]).toMatchObject({ tabla: 'categories', eq: [['id', 'c1'], ['tournament_id', 't1']] })
    expect(update(llamadas)).toMatchObject({ tabla: 'players', update: { category_id: 'c1' }, eq: [['id', 'p1'], ['tournament_id', 't1']] })
    expect(mockContexto).not.toHaveBeenCalled()
  })

  it('categoría de otro torneo: no escribe', async () => {
    const { svc, llamadas } = cliente({ lecturas: { categories: { data: null, error: null } } })
    expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c9')).toBe('categoria_ajena')
    expect(update(llamadas)).toBeUndefined()
  })

  it('null quita la categoría sin validar categoría', async () => {
    const { svc, llamadas } = cliente()
    expect(await asignarCategoriaInscrito(svc, 't1', 'p1', null)).toBe('ok')
    expect(llamadas.some((l) => l.tabla === 'categories')).toBe(false)
    expect(update(llamadas)).toMatchObject({ tabla: 'players', update: { category_id: null } })
  })

  it('el jugador no es del torneo: no_inscrito', async () => {
    expect(await asignarCategoriaInscrito(cliente({ lecturas: { players: { data: null, error: null } } }).svc, 't1', 'p1', 'c1')).toBe('no_inscrito')
    expect(await asignarCategoriaInscrito(cliente({ actualizados: { data: [], error: null } }).svc, 't1', 'p1', 'c1')).toBe('no_inscrito')
  })

  it('falla la base: error', async () => {
    expect(await asignarCategoriaInscrito(cliente({ lecturas: { categories: { data: null, error: { message: 'x' } } } }).svc, 't1', 'p1', 'c1')).toBe('error')
    expect(await asignarCategoriaInscrito(cliente({ actualizados: { data: null, error: { message: 'x' } } }).svc, 't1', 'p1', null)).toBe('error')
  })

  describe('el tee confirmado tal cual vuelve a sugerido (Fable P1-1)', () => {
    const conAzulDeJr = { data: { tee_id: 'azul-m', genero: 'M', status: 'approved', categories: { default_tee_color: 'Azul', gender: null } }, error: null }

    it('confirmó el azul de Team Jr. y pasa a Team Sr. (blanco): el UPDATE limpia el tee_id', async () => {
      const { svc, llamadas } = cliente({ lecturas: { players: conAzulDeJr } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok_tee_sugerido')
      expect(mockContexto).toHaveBeenCalledWith(svc, 'cancha', null)
      expect(update(llamadas)).toMatchObject({ update: { category_id: 'c1', tee_id: null } })
    })

    it('tee elegido a mano (negras, distinto de lo sugerido): se respeta', async () => {
      const aMano = { data: { ...conAzulDeJr.data, tee_id: 'negras-m' }, error: null }
      const { svc, llamadas } = cliente({ lecturas: { players: aMano } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok')
      expect(update(llamadas)!.update).toEqual({ category_id: 'c1' })
    })

    it('no se pudieron leer los tees: igual cambia el equipo, sin tocar el tee (y queda registrado)', async () => {
      mockContexto.mockRejectedValue(new Error('caída'))
      const { svc, llamadas } = cliente({ lecturas: { players: conAzulDeJr } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok')
      expect(update(llamadas)!.update).toEqual({ category_id: 'c1' })
      const { captureError } = await import('@/lib/error-tracking')
      expect(captureError).toHaveBeenCalled()
    })
  })
})
