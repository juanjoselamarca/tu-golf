// Borrar una inscripción antes de iniciar: una sola RPC (borrar_inscrito) valida, desarma si hace falta y borra.
import { describe, it, expect, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { borrarInscrito, MENSAJES_BORRAR_INSCRITO } from './borrar-inscrito'

type Res = { data: unknown; error: { code?: string; message?: string } | null }
function svcFalso(rpc: Res[]) {
  const llamadas: string[] = []
  const svc = {
    rpc: vi.fn(async (nombre: string, args: unknown) => { llamadas.push(`rpc:${nombre}:${JSON.stringify(args)}`); return rpc.shift() ?? { data: null, error: null } }),
    from: vi.fn((tabla: string) => { llamadas.push(`from:${tabla}`); throw new Error('no debe escribir tablas directo') }),
  }
  return { svc: svc as never, llamadas }
}

const ABIERTO = { id: 'T', status: 'open' }

describe('borrarInscrito', () => {
  it('borra por la RPC (una transacción) y nunca con un DELETE directo de service_role', async () => {
    const { svc, llamadas } = svcFalso([{ data: { borrado: true, llave_desarmada: false }, error: null }])
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: true, llaveDesarmada: false })
    expect(llamadas).toEqual(['rpc:borrar_inscrito:{"p_torneo":"T","p_player":"p"}'])
  })

  it('estaba en la llave: la RPC la desarmó y la respuesta lo dice', async () => {
    const { svc } = svcFalso([{ data: { borrado: true, llave_desarmada: true }, error: null }])
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: true, llaveDesarmada: true })
  })

  it('torneo empezado: 409 sin llamar a la base', async () => {
    const { svc, llamadas } = svcFalso([])
    expect(await borrarInscrito(svc, { id: 'T', status: 'in_progress' }, 'p')).toEqual({ ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado })
    expect(llamadas).toEqual([])
  })

  it('torneo abierto con un grupo que ya tiene tarjeta, o inicio concurrente (P0003): 409', async () => {
    const { svc } = svcFalso([{ data: null, error: { code: 'P0003', message: 'empezó' } }])
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado })
  })

  it('deadlock (40P01): reintenta', async () => {
    const { svc } = svcFalso([{ data: null, error: { code: '40P01' } }, { data: { borrado: true, llave_desarmada: true }, error: null }])
    expect(await borrarInscrito(svc, ABIERTO, 'p')).toEqual({ ok: true, llaveDesarmada: true })
  })

  it('otro error: lanza (la ruta responde 500)', async () => {
    const { svc } = svcFalso([{ data: null, error: { code: 'XX000', message: 'boom' } }])
    await expect(borrarInscrito(svc, ABIERTO, 'p')).rejects.toThrow('boom')
  })

  it('no es de este torneo (borrado false) o el torneo no existe (P0002): 404', async () => {
    const a = svcFalso([{ data: { borrado: false, llave_desarmada: false }, error: null }])
    expect(await borrarInscrito(a.svc, ABIERTO, 'p')).toEqual({ ok: false, status: 404, error: MENSAJES_BORRAR_INSCRITO.noEncontrado })
    const b = svcFalso([{ data: null, error: { code: 'P0002', message: 'no existe' } }])
    expect(await borrarInscrito(b.svc, ABIERTO, 'p')).toEqual({ ok: false, status: 404, error: MENSAJES_BORRAR_INSCRITO.noEncontrado })
  })
})
