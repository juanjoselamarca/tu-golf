import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const mockContexto = vi.fn()
vi.mock('./contexto-tees-del-torneo', () => ({ contextoTeesDelTorneo: (...a: unknown[]) => mockContexto(...a) }))

import { asignarCategoriaInscrito } from './categoria-inscrito'

type Resp = { data: unknown; error: unknown }
/**
 * Cliente falso: registra filtros y cada update; `lecturas[tabla]` es lo que devuelve cada maybeSingle y `actualizados`
 * lo que devuelve cada update, en orden (uno solo = todos iguales).
 */
function cliente({
  lecturas = {} as Record<string, Resp>,
  actualizados = { data: [{ id: 'p1' }], error: null } as Resp | Resp[],
} = {}) {
  const respuestas = Array.isArray(actualizados) ? [...actualizados] : null
  const base: Record<string, Resp> = {
    categories: { data: { id: 'c1', default_tee_color: 'Blanco', gender: null }, error: null },
    players: { data: { tee_id: null, genero: 'M', status: 'approved', categories: null }, error: null },
    tournaments: { data: { course_id: 'cancha', tees: null, status: 'open' }, error: null },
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
      q.is = (c: string, v: unknown) => { ll.eq.push([c, v]); return q }
      q.then = (r: (v: unknown) => unknown) =>
        Promise.resolve(respuestas ? (respuestas.shift() ?? { data: [], error: null }) : actualizados).then(r)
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
const updates = (ll: ReturnType<typeof cliente>['llamadas']) => ll.filter((l) => l.update !== undefined)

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

    it('limpia solo si el tee sigue siendo el que se leyó (P2-3): el UPDATE va condicionado a ese tee_id', async () => {
      const { svc, llamadas } = cliente({ lecturas: { players: conAzulDeJr } })
      await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')
      expect(update(llamadas)!.eq).toEqual(expect.arrayContaining([['id', 'p1'], ['tournament_id', 't1'], ['tee_id', 'azul-m']]))
    })

    it('otro organizador le cambió el tee entre medio (0 filas): se guarda solo el equipo y su tee nuevo se respeta', async () => {
      const { svc, llamadas } = cliente({
        lecturas: { players: conAzulDeJr },
        actualizados: [{ data: [], error: null }, { data: [{ id: 'p1', tee_id: 'negras-m' }], error: null }],
      })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok')
      const [primero, segundo] = updates(llamadas)
      expect(primero.update).toEqual({ category_id: 'c1', tee_id: null })
      expect(segundo.update).toEqual({ category_id: 'c1' })
      expect(segundo.eq).toEqual([['id', 'p1'], ['tournament_id', 't1']])
    })

    it('0 filas porque otro le quitó el tee entre medio (queda null): el respaldo lo ve y responde ok_tee_sugerido', async () => {
      const { svc } = cliente({
        lecturas: { players: conAzulDeJr },
        actualizados: [{ data: [], error: null }, { data: [{ id: 'p1', tee_id: null }], error: null }],
      })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok_tee_sugerido')
    })

    it('antes de iniciar, pasa a «Sin equipo» y no queda sugerencia: se limpia (queda «Elegir tee», P1-2)', async () => {
      const { svc, llamadas } = cliente({ lecturas: { players: conAzulDeJr } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', null)).toBe('ok_tee_sugerido')
      expect(update(llamadas)!.update).toEqual({ category_id: null, tee_id: null })
    })

    it('en juego, pasa a «Sin equipo» y no queda sugerencia: el tee se conserva', async () => {
      const { svc, llamadas } = cliente({
        lecturas: { players: conAzulDeJr, tournaments: { data: { course_id: 'cancha', tees: null, status: 'in_progress' }, error: null } },
      })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', null)).toBe('ok')
      expect(update(llamadas)!.update).toEqual({ category_id: null })
    })

    it('tee elegido a mano (negras, distinto de lo sugerido): se respeta', async () => {
      const aMano = { data: { ...conAzulDeJr.data, tee_id: 'negras-m' }, error: null }
      const { svc, llamadas } = cliente({ lecturas: { players: aMano } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok')
      expect(update(llamadas)!.update).toEqual({ category_id: 'c1' })
    })

    it('no se pudieron leer los tees: error y no escribe nada (el panel revierte y avisa; P2-2)', async () => {
      mockContexto.mockRejectedValue(new Error('caída'))
      const { svc, llamadas } = cliente({ lecturas: { players: conAzulDeJr } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('error')
      expect(update(llamadas)).toBeUndefined()
      const { captureError } = await import('@/lib/error-tracking')
      expect(captureError).toHaveBeenCalled()
    })
  })

  describe('en juego, sin tee propio: el cambio de categoría nunca lo deja sin tee (Fable #1165 P2)', () => {
    const juegaAzulDeJr = { data: { tee_id: null, genero: 'M', status: 'approved', categories: { default_tee_color: 'Azul', gender: null } }, error: null }
    const enJuego = { data: { course_id: 'cancha', tees: null, status: 'in_progress' }, error: null }
    const sinTeeEnLaCancha = { data: { id: 'c9', default_tee_color: 'Dorado', gender: null }, error: null }

    it('pasa a una categoría cuyo tee no está en la cancha: se guarda con el azul que juega fijado como su tee', async () => {
      const { svc, llamadas } = cliente({ lecturas: { players: juegaAzulDeJr, tournaments: enJuego, categories: sinTeeEnLaCancha } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c9')).toEqual({ teeFijado: 'azul-m' })
      const u = update(llamadas)!
      expect(u.update).toEqual({ category_id: 'c9', tee_id: 'azul-m' })
      // Solo si sigue sin tee propio: uno que eligió otro organizador entre medio no se pisa.
      expect(u.eq).toEqual(expect.arrayContaining([['id', 'p1'], ['tournament_id', 't1'], ['tee_id', null]]))
    })

    it('pasa a «Sin equipo» en un torneo sin tee: igual, se le fija el que juega', async () => {
      const { svc } = cliente({ lecturas: { players: juegaAzulDeJr, tournaments: enJuego } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', null)).toEqual({ teeFijado: 'azul-m' })
    })

    it('otro organizador le eligió un tee entre medio (0 filas): se guarda solo el equipo', async () => {
      const { svc, llamadas } = cliente({
        lecturas: { players: juegaAzulDeJr, tournaments: enJuego, categories: sinTeeEnLaCancha },
        actualizados: [{ data: [], error: null }, { data: [{ id: 'p1', tee_id: 'negras-m' }], error: null }],
      })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c9')).toBe('ok')
      expect(updates(llamadas)[1].update).toEqual({ category_id: 'c9' })
    })

    it('la categoría nueva sí trae un tee de la cancha: no se fija nada (juega el de su equipo nuevo)', async () => {
      const { svc, llamadas } = cliente({ lecturas: { players: juegaAzulDeJr, tournaments: enJuego } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok')
      expect(update(llamadas)!.update).toEqual({ category_id: 'c1' })
    })

    it('antes de iniciar no se fija nada ni se leen los tees: la lista pide «Elegir tee» y el inicio lo frena', async () => {
      const { svc, llamadas } = cliente({ lecturas: { players: juegaAzulDeJr, categories: sinTeeEnLaCancha } })
      expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c9')).toBe('ok')
      expect(update(llamadas)!.update).toEqual({ category_id: 'c9' })
      expect(mockContexto).not.toHaveBeenCalled()
    })
  })
})
