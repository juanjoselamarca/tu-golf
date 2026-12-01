import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { asignarCategoriaInscrito } from './categoria-inscrito'

/** Cliente falso: registra filtros y el update; `categoria` y `actualizados` son lo que devuelve la base. */
function cliente({ categoria = { data: { id: 'c1' } as unknown, error: null as unknown }, actualizados = { data: [{ id: 'p1' }] as unknown, error: null as unknown } } = {}) {
  const llamadas: Array<{ tabla: string; update?: unknown; eq: Array<[string, unknown]> }> = []
  const svc = {
    from: (tabla: string) => {
      const ll = { tabla, eq: [] as Array<[string, unknown]>, update: undefined as unknown }
      llamadas.push(ll)
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.update = (v: unknown) => { ll.update = v; return q }
      q.eq = (c: string, v: unknown) => { ll.eq.push([c, v]); return q }
      q.maybeSingle = async () => categoria
      q.then = (r: (v: unknown) => unknown) => Promise.resolve(actualizados).then(r)
      return q
    },
  }
  return { svc: svc as never, llamadas }
}

describe('asignarCategoriaInscrito', () => {
  it('categoría del torneo: escribe category_id acotado al jugador Y al torneo', async () => {
    const { svc, llamadas } = cliente()
    expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('ok')
    expect(llamadas[0]).toMatchObject({ tabla: 'categories', eq: [['id', 'c1'], ['tournament_id', 't1']] })
    expect(llamadas[1]).toMatchObject({ tabla: 'players', update: { category_id: 'c1' }, eq: [['id', 'p1'], ['tournament_id', 't1']] })
  })

  it('categoría de otro torneo: no escribe', async () => {
    const { svc, llamadas } = cliente({ categoria: { data: null, error: null } })
    expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c9')).toBe('categoria_ajena')
    expect(llamadas).toHaveLength(1)
  })

  it('null quita la categoría sin validar nada', async () => {
    const { svc, llamadas } = cliente()
    expect(await asignarCategoriaInscrito(svc, 't1', 'p1', null)).toBe('ok')
    expect(llamadas).toHaveLength(1)
    expect(llamadas[0]).toMatchObject({ tabla: 'players', update: { category_id: null } })
  })

  it('el jugador no es del torneo: no_inscrito (0 filas)', async () => {
    const { svc } = cliente({ actualizados: { data: [], error: null } })
    expect(await asignarCategoriaInscrito(svc, 't1', 'p1', 'c1')).toBe('no_inscrito')
  })

  it('falla la base: error', async () => {
    expect(await asignarCategoriaInscrito(cliente({ categoria: { data: null, error: { message: 'x' } } }).svc, 't1', 'p1', 'c1')).toBe('error')
    expect(await asignarCategoriaInscrito(cliente({ actualizados: { data: null, error: { message: 'x' } } }).svc, 't1', 'p1', null)).toBe('error')
  })
})
