import { describe, it, expect, vi } from 'vitest'
import type { CourseData } from '@/golf/core/course-handicap'
import { conHcpAMano, hcpManualDeLaRonda, inversaParaElEquipo } from './hcp-a-mano'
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

describe('inversaParaElEquipo', () => {
  const individual = vi.fn((): IndiceParaHcp => ({ estado: 'listo', indice: 99 }))
  const azul = { slope: 128, courseRating: 71.2, par: 72 } as CourseData
  const con = (datos: CourseData | null | undefined, fallo = false) => {
    const datosDe = vi.fn(() => datos)
    return { datosDe, inversa: inversaParaElEquipo(individual, { datosDe, fallo }) }
  }

  it('sin tee (`null` o sin valor) pregunta por ninguno y no inventa un índice: espera, y si la lectura falló lo dice', () => {
    for (const tee of [null, undefined]) {
      const { datosDe, inversa } = con(undefined)
      expect(inversa(14, tee)).toEqual({ estado: 'cargando' })
      expect(datosDe).toHaveBeenCalledWith(null)
      expect(con(undefined, true).inversa(14, tee)).toEqual({ estado: 'sin-dato' })
    }
  })
  it('sin tee y con la cancha leída sin sus datos, el índice es el mismo HCP escrito', () => {
    expect(con(null).inversa(14, null)).toEqual({ estado: 'listo', indice: 14 })
  })
  it('con los datos del tee usa los del equipo, no la respuesta individual', () => {
    const r = con(azul).inversa(14, 'azul')
    expect(r.estado === 'listo' && Math.round((r.indice * 128) / 113 + 71.2 - 72)).toBe(14)
  })
  it('si la individual no está lista, es esa respuesta', () => {
    for (const estado of ['cargando', 'sin-dato'] as const) {
      individual.mockReturnValueOnce({ estado })
      expect(con(azul).inversa(14, null)).toEqual({ estado })
    }
  })
})
