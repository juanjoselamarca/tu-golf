// Cambio de cancha: el tee de cada inscrito pasa al de la cancha nueva con el mismo nombre y género (revisión Fable
// #1085, P2). Antes quedaba apuntando a la cancha anterior y el jugador caía en silencio a «sin tee».
import { describe, it, expect, vi } from 'vitest'

vi.mock('./tabla-si-del-match', () => ({
  contextoTeesDelTorneo: async () => ({
    courseTees: [
      { id: 'n-azul', nombre: 'Azul', genero: 'M' },
      { id: 'n-rojo-f', nombre: 'Rojo', genero: 'F' },
    ],
  }),
}))

import { remapearTeesPorCambioDeCancha } from './remapear-tees-por-cancha'

function cliente(inscritos: unknown[], viejos: unknown[], errorAlEscribir: unknown = null) {
  const escritos: unknown[][] = []
  const from = (tabla: string) => {
    if (tabla === 'players') {
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = () => q
      q.not = async () => ({ data: inscritos, error: null })
      q.update = (fila: unknown) => {
        const u: Record<string, unknown> = {}
        let n = 0
        u.eq = (_c: string, v: unknown) => { if (++n === 1) escritos.push([v, fila]); return n === 2 ? Promise.resolve({ error: errorAlEscribir }) : u }
        return u
      }
      return q
    }
    return { select: () => ({ in: async () => ({ data: viejos, error: null }) }) }
  }
  return { sb: { from } as never, escritos }
}

describe('remapearTeesPorCambioDeCancha', () => {
  it('escribe el equivalente, deja en null lo que no lo tiene y lo cuenta', async () => {
    const { sb, escritos } = cliente(
      [{ id: 'p1', tee_id: 'v-azul' }, { id: 'p2', tee_id: 'v-negras' }, { id: 'p3', tee_id: 'v-rojo-f' }],
      [{ id: 'v-azul', nombre: 'Azul', genero: 'M' }, { id: 'v-negras', nombre: 'Negras', genero: 'M' }, { id: 'v-rojo-f', nombre: 'rojo', genero: 'Damas' }],
    )
    expect(await remapearTeesPorCambioDeCancha(sb, 't', 'c2')).toBe(1)
    expect(escritos).toEqual([
      ['p1', { tee_id: 'n-azul' }],
      ['p2', { tee_id: null }],
      ['p3', { tee_id: 'n-rojo-f' }],
    ])
  })

  it('nadie con tee elegido: 0, sin leer la cancha', async () => {
    const { sb, escritos } = cliente([], [])
    expect(await remapearTeesPorCambioDeCancha(sb, 't', 'c2')).toBe(0)
    expect(escritos).toEqual([])
  })

  it('falla una escritura: lanza (el caller avisa que hay que revisar los tees)', async () => {
    const { sb } = cliente([{ id: 'p1', tee_id: 'v-azul' }], [{ id: 'v-azul', nombre: 'Azul', genero: 'M' }], { message: 'x' })
    await expect(remapearTeesPorCambioDeCancha(sb, 't', 'c2')).rejects.toThrow(/tee del inscrito p1/)
  })
})
