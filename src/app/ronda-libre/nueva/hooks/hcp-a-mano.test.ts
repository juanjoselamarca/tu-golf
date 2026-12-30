import { describe, it, expect } from 'vitest'
import { conHcpAMano, hcpManualDeLaRonda } from './hcp-a-mano'
import type { IndiceParaHcp } from './useHandicapDeCancha'

const juan = { id: 'c', nombre: 'Juan', indice: 12.4, tees: 'blanco' }
const diego = { id: 'r1', nombre: 'Diego', indice: null, tees: 'azul' }

describe('conHcpAMano', () => {
  it('sin HCP a mano no toca a nadie', () => {
    const r = conHcpAMano([juan, diego], () => null, () => { throw new Error('no se consulta') })
    expect(r.jugadores.map(j => j.indice)).toEqual([12.4, null])
    expect(r.problema).toBeNull()
  })

  it('con el dato listo, el índice es el que da ese HCP con el tee del jugador', () => {
    const tees: string[] = []
    const r = conHcpAMano([juan, diego], id => (id === 'r1' ? 11 : null), (hcp, tee) => {
      tees.push(String(tee))
      return { estado: 'listo', indice: hcp - 2.3 }
    })
    expect(tees).toEqual(['azul'])
    expect(r.jugadores[1]).toMatchObject({ indice: 8.7, hcpManual: 11 })
    expect(r.jugadores[0]).toMatchObject({ indice: 12.4, hcpManual: null })
  })

  it('guarda el índice propio del jugador: el HCP a mano vale solo para esta ronda', () => {
    const r = conHcpAMano([juan, diego], id => (id === 'c' ? 14 : id === 'r1' ? 11 : null), hcp => ({ estado: 'listo', indice: hcp - 2 }))
    expect(r.jugadores[0]).toMatchObject({ indice: 12, hcpManual: 14, indicePropio: 12.4 })
    expect(r.jugadores[1]).toMatchObject({ indice: 9, hcpManual: 11, indicePropio: null })
  })

  const casos: Array<[IndiceParaHcp, string, boolean, boolean]> = [
    [{ estado: 'cargando' }, 'Cargando la cancha…', false, false],
    [{ estado: 'sin-dato' }, 'No pudimos cargar la cancha', true, false],
    [{ estado: 'fuera-de-rango' }, 'HCP 11 no existe con ese tee', false, true],
  ]
  for (const [estado, titulo, reintentable, esError] of casos) {
    it(`${estado.estado}: el jugador queda sin índice y la ronda no se crea`, () => {
      const r = conHcpAMano([juan, diego], id => (id === 'r1' ? 11 : null), () => estado)
      expect(r.jugadores[1].indice).toBeNull()
      expect(r.problema?.titulo).toBe(titulo)
      expect(r.reintentable).toBe(reintentable)
      expect(Boolean(r.problema?.esError)).toBe(esError)
    })
  }

  it('el HCP del creador también se puede poner a mano', () => {
    const r = conHcpAMano([juan], () => 20, () => ({ estado: 'listo', indice: 17.1 }))
    expect(r.jugadores[0]).toMatchObject({ indice: 17.1, hcpManual: 20 })
  })
})

describe('hcpManualDeLaRonda', () => {
  it('en gross el HCP escrito no cambia el índice que se guarda (ni se consulta la cancha)', () => {
    const r = conHcpAMano([juan, diego], hcpManualDeLaRonda('gross', () => 20), () => { throw new Error('no se consulta') })
    expect(r.jugadores.map(j => [j.indice, j.hcpManual])).toEqual([[12.4, null], [null, null]])
    expect(r.problema).toBeNull()
  })

  it('en neto sí cuenta', () => {
    expect(hcpManualDeLaRonda('neto', () => 20)('c')).toBe(20)
  })
})
