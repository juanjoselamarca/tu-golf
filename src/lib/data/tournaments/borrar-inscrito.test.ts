// Borrar una inscripción antes de iniciar: si está en la llave, desarma primero (desarmar_llave) y después borra.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('server-only', () => ({}))
const cruces = vi.fn()
vi.mock('./llave', () => ({ leerCrucesDeLaLlave: (...a: unknown[]) => cruces(...a) }))

import { borrarInscrito, MENSAJES_BORRAR_INSCRITO } from './borrar-inscrito'

type Res = { data: unknown; error: { code?: string; message?: string } | null }
function svcFalso(rpc: Res[], borrado: Res) {
  const llamadas: string[] = []
  const eqs: unknown[][] = []
  const svc = {
    rpc: vi.fn(async (nombre: string, args: unknown) => { llamadas.push(`rpc:${nombre}:${JSON.stringify(args)}`); return rpc.shift() ?? { data: null, error: null } }),
    from: vi.fn((tabla: string) => {
      llamadas.push(`delete:${tabla}`)
      const q = {
        delete: () => q,
        eq: (...a: unknown[]) => { eqs.push(a); return q },
        select: async () => borrado,
      }
      return q
    }),
  }
  return { svc: svc as never, llamadas, eqs }
}

const ABIERTO = { id: 'T', status: 'open' }
const fila = (a: string | null, b: string | null) => ({ a, b })

describe('borrarInscrito', () => {
  beforeEach(() => { cruces.mockReset(); cruces.mockResolvedValue([]) })

  it('sin llave: borra sin desarmar nada', async () => {
    const { svc, llamadas, eqs } = svcFalso([], { data: [{ id: 'p' }], error: null })
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: true, llaveDesarmada: false })
    expect(llamadas).toEqual(['delete:players'])
    expect(eqs).toEqual([['id', 'p'], ['tournament_id', 'T']])
  })

  it('con la llave armada y él en ella: desarma primero y después borra', async () => {
    cruces.mockResolvedValue([fila('x', 'y'), fila('p', 'z')])
    const { svc, llamadas } = svcFalso([{ data: { cruces: 3, grupos: 2 }, error: null }], { data: [{ id: 'p' }], error: null })
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: true, llaveDesarmada: true })
    expect(llamadas).toEqual(['rpc:desarmar_llave:{"p_torneo":"T"}', 'delete:players'])
  })

  it('con la llave armada sin él (inscrito nuevo): no la desarma', async () => {
    cruces.mockResolvedValue([fila('x', 'y')])
    const { svc, llamadas } = svcFalso([], { data: [{ id: 'p' }], error: null })
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: true, llaveDesarmada: false })
    expect(llamadas).toEqual(['delete:players'])
  })

  it('torneo empezado: 409 sin leer ni tocar nada', async () => {
    const { svc, llamadas } = svcFalso([], { data: [], error: null })
    expect(await borrarInscrito(svc, { id: 'T', status: 'in_progress' }, 'p')).toEqual({ ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado })
    expect(llamadas).toEqual([])
    expect(cruces).not.toHaveBeenCalled()
  })

  it('empezó entre la lectura y el desarme (P0003): 409 y no borra', async () => {
    cruces.mockResolvedValue([fila('p', 'z')])
    const { svc, llamadas } = svcFalso([{ data: null, error: { code: 'P0003', message: 'empezó' } }], { data: [], error: null })
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toMatchObject({ ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado })
    expect(llamadas).not.toContain('delete:players')
  })

  it('deadlock al desarmar (40P01): reintenta', async () => {
    cruces.mockResolvedValue([fila('p', 'z')])
    const { svc } = svcFalso([{ data: null, error: { code: '40P01' } }, { data: {}, error: null }], { data: [{ id: 'p' }], error: null })
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: true, llaveDesarmada: true })
  })

  it('otro error al desarmar: lanza (la ruta responde 500)', async () => {
    cruces.mockResolvedValue([fila('p', 'z')])
    const { svc } = svcFalso([{ data: null, error: { code: 'XX000', message: 'boom' } }], { data: [], error: null })
    await expect(borrarInscrito(svc, ABIERTO, 'p')).rejects.toThrow('boom')
  })

  it('alguien re-armó la llave con él entre medio (23503 de los cruces): 409 «intenta de nuevo»', async () => {
    const { svc } = svcFalso([], { data: null, error: { code: '23503', message: 'violates foreign key constraint on table "tournament_bracket_matches"' } })
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.llaveCambio })
  })

  it('el trigger de grupos fijos (pestaña vieja): 409', async () => {
    const { svc } = svcFalso([], { data: null, error: { code: 'P0001', message: 'El torneo ya empezó: no se borran inscritos' } })
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toMatchObject({ status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado })
  })

  it('no es de este torneo (0 filas): 404', async () => {
    const { svc } = svcFalso([], { data: [], error: null })
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: false, status: 404, error: MENSAJES_BORRAR_INSCRITO.noEncontrado })
  })
})
