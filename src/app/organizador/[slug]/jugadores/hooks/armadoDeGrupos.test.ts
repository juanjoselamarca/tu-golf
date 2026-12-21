import { describe, it, expect } from 'vitest'
import { planDeGrupos, tamanosDeLosGrupos, type GrupoParaArmar } from './armadoDeGrupos'
import { parejaParaElTrio } from '@/golf/torneo/trio-de-parejas'

const jugadores = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `j${i + 1}`, nombre: `Nombre${i + 1} Apellido${i + 1}`, indice: n - i }))
const individual = { tamano: 4, orden: 'lista', unidad: 'grupo', equipos: false } as const
const parejas = { tamano: 2, orden: 'lista', unidad: 'pareja', equipos: true } as const
const grupo = (id: string, orden: number, n: number): GrupoParaArmar => ({ id, nombre: `Grupo ${orden + 1}`, orden, jugadores: n })

describe('tamanosDeLosGrupos', () => {
  it.each([[4, [4]], [24, Array(6).fill(4)], [100, Array(25).fill(4)], [25, [4, 4, 4, 4, 3, 3, 3]], [5, [3, 2]], [9, [3, 3, 3]], [1, [1]], [0, []]])('%i jugadores', (n, esperado) => {
    expect(tamanosDeLosGrupos(n, 4)).toEqual(esperado)
  })
  it('nadie sale solo con 2 jugadores o más, ni pasa del tamaño, y no se pierde nadie', () => {
    for (const tamano of [3, 4]) for (let n = 2; n <= 144; n++) {
      const t = tamanosDeLosGrupos(n, tamano)
      expect(t.reduce((a, b) => a + b, 0)).toBe(n)
      expect(Math.min(...t)).toBeGreaterThan(1)
      expect(Math.max(...t)).toBeLessThanOrEqual(tamano)
    }
  })
})

describe('planDeGrupos · individual', () => {
  it('en el orden de la lista: Grupo 1 son los cuatro primeros', () => {
    const { grupos, fuera } = planDeGrupos(jugadores(24), [], individual)
    expect(grupos.map((g) => g.nombre)).toEqual(['Grupo 1', 'Grupo 2', 'Grupo 3', 'Grupo 4', 'Grupo 5', 'Grupo 6'])
    expect(grupos.map((g) => g.orden)).toEqual([0, 1, 2, 3, 4, 5])
    expect(grupos[0].agregar).toEqual(['j1', 'j2', 'j3', 'j4'])
    expect(fuera).toEqual([])
  })
  it('por índice: los de índice más bajo juntos, sin índice al final', () => {
    const { grupos } = planDeGrupos([{ id: 'x', nombre: 'Sin', indice: null }, ...jugadores(7)], [], { ...individual, orden: 'indice' })
    expect(grupos[0].agregar).toEqual(['j7', 'j6', 'j5', 'j4'])
    expect(grupos[1].agregar.at(-1)).toBe('x')
  })
  it('ocupa los grupos vacíos, no toca los que tienen gente y numera desde el último', () => {
    const { grupos } = planDeGrupos(jugadores(8), [grupo('a', 0, 4), grupo('b', 1, 0)], individual)
    expect(grupos.map((g) => [g.id, g.nombre])).toEqual([['b', 'Grupo 2'], [null, 'Grupo 3']])
  })
  it('uno que llega tarde entra al grupo con menos gente, no sale solo', () => {
    const { grupos } = planDeGrupos(jugadores(1), [grupo('a', 0, 4), grupo('b', 1, 3), grupo('c', 2, 2)], individual)
    expect(grupos).toEqual([{ id: 'c', nombre: 'Grupo 3', orden: 2, agregar: ['j1'] }])
  })
  it('uno que llega tarde con todos los grupos llenos abre uno nuevo', () => {
    expect(planDeGrupos(jugadores(1), [grupo('a', 0, 4)], individual).grupos[0].id).toBeNull()
  })
})

describe('planDeGrupos · parejas y equipos', () => {
  it('parejas en el orden de la lista: 1 con 2, 3 con 4, con nombres distintos', () => {
    const { grupos, fuera } = planDeGrupos(jugadores(16), [], parejas)
    expect(grupos).toHaveLength(8)
    expect(grupos[0].agregar).toEqual(['j1', 'j2'])
    expect(new Set(grupos.map((g) => g.nombre)).size).toBe(8)
    expect(fuera).toEqual([])
  })
  it('por índice: el mejor con el más alto', () => {
    const { grupos } = planDeGrupos(jugadores(4), [], { ...parejas, orden: 'indice' })
    expect(grupos.map((g) => g.agregar)).toEqual([['j4', 'j1'], ['j3', 'j2']])
  })
  it('impares: el que sobra queda fuera, no se arma una pareja de uno', () => {
    const { grupos, fuera } = planDeGrupos(jugadores(5), [], parejas)
    expect(grupos).toHaveLength(2)
    expect(fuera).toEqual(['j5'])
  })
  it('equipos de 4 por índice: cada jugador una sola vez y equipos completos', () => {
    const { grupos } = planDeGrupos(jugadores(100), [], { tamano: 4, orden: 'indice', unidad: 'equipo', equipos: true })
    expect(grupos).toHaveLength(25)
    expect(grupos.every((g) => g.agregar.length === 4)).toBe(true)
    expect(new Set(grupos.flatMap((g) => g.agregar)).size).toBe(100)
    expect(grupos[24].nombre).toBe('Equipo 25')
  })
})

describe('parejaParaElTrio (scramble de parejas con uno sin pareja)', () => {
  const pareja = (id: string, orden: number, indices: Array<number | null>) => ({ id, orden, indices })
  it('el tercero va a la pareja de números más altos', () => {
    expect(parejaParaElTrio([pareja('e1', 1, [2, 4]), pareja('e2', 2, [10, 18]), pareja('e3', 3, [5, 9])])).toBe('e2')
  })
  it('empate: la última', () => {
    expect(parejaParaElTrio([pareja('e1', 1, [10, 10]), pareja('e2', 2, [12, 8])])).toBe('e2')
  })
  it('una pareja con alguien sin número va al final', () => {
    expect(parejaParaElTrio([pareja('e1', 1, [30, null]), pareja('e2', 2, [1, 2])])).toBe('e2')
    expect(parejaParaElTrio([pareja('e1', 1, [null, null]), pareja('e2', 2, [3, null])])).toBe('e2')
  })
  it('sin parejas: null', () => {
    expect(parejaParaElTrio([])).toBeNull()
  })
})
