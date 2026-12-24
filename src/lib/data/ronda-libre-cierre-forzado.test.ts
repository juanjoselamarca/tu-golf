// Cierre forzado: las tarjetas de cruces de una llave no se cierran por edad; si no se sabe cuáles son, no se cierra nada.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { cruces } = vi.hoisted(() => ({ cruces: vi.fn() }))
vi.mock('./tournaments/cruce-de-la-tarjeta', () => ({ rondasDeCrucesDeLlave: cruces }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { cerrarRondasAbandonadas } from './ronda-libre-cierre-forzado'

function cliente(viejas: string[]) {
  const updates: Array<{ ids: string[]; estado: unknown; valores: unknown }> = []
  const from = () => {
    let ids: string[] = []
    let valores: unknown = null
    const filtros: Record<string, unknown> = {}
    const q = {
      select: () => q,
      update: (v: unknown) => { valores = v; return q },
      eq: (c: string, v: unknown) => { filtros[c] = v; return q },
      lt: (c: string, v: unknown) => { filtros[c] = v; return Promise.resolve({ data: viejas.map((id) => ({ id })), error: null }) },
      in: (_c: string, v: string[]) => { ids = v; return q },
      then: (ok: (r: unknown) => unknown) => {
        updates.push({ ids, estado: filtros.estado, valores })
        return Promise.resolve({ data: ids.map((id) => ({ id, codigo: `C-${id}`, formato_juego: 'match_play' })), error: null }).then(ok)
      },
    }
    return q
  }
  return { cliente: { from } as never, updates }
}

// Con llaves: lo que devuelve un beforeEach, vitest lo corre como limpieza (y el mock que lanza tumbaría el test).
beforeEach(() => { cruces.mockReset() })

describe('cerrarRondasAbandonadas', () => {
  it('no cierra las tarjetas de cruces de llave; cierra el resto solo si sigue en curso', async () => {
    cruces.mockResolvedValue(new Set(['r2']))
    const { cliente: c, updates } = cliente(['r1', 'r2', 'r3'])
    const res = await cerrarRondasAbandonadas(c, '2026-12-23T00:00:00Z')
    expect(res.cerradas.map((r) => r.id)).toEqual(['r1', 'r3'])
    expect(res.crucesExcluidos).toBe(1)
    expect(updates).toEqual([{ ids: ['r1', 'r3'], estado: 'en_curso', valores: { estado: 'finalizada' } }])
  })

  it('sin rondas viejas: ni pregunta por cruces', async () => {
    const { cliente: c } = cliente([])
    expect(await cerrarRondasAbandonadas(c, 'x')).toEqual({ cerradas: [], crucesExcluidos: 0 })
    expect(cruces).not.toHaveBeenCalled()
  })

  it('no se puede saber cuáles son cruces: lanza sin cerrar nada', async () => {
    cruces.mockImplementation(async () => { throw new Error('lectura caída') })
    const { cliente: c, updates } = cliente(['r1'])
    await expect(cerrarRondasAbandonadas(c, 'x')).rejects.toThrow('lectura caída')
    expect(updates).toHaveLength(0)
  })
})
