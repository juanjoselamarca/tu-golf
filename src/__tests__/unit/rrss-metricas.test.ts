// La revisión semanal decide qué reel viene después. Si juzga con muy poca gente, o si una pieza
// excepcional se compara contra sí misma, manda a producir (o a cortar) lo equivocado.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  agregarLectura,
  agregarPieza,
  leerMetricas,
  lecturasPendientes,
  mediana,
  radar,
  revisar,
  validarLectura,
  vistasANumero,
} from '../../../scripts/rrss/metricas.mjs'

const lectura = (espectadores: number, senales: number, fecha = '2026-12-10T12:00:00.000Z') => ({
  fecha,
  visualizaciones: espectadores + 10,
  espectadores,
  me_gusta: 1,
  comentarios: 0,
  guardados: 0,
  compartidos: senales,
  seguidores: 0,
})
const pieza = (id: string, ...lecturas: ReturnType<typeof lectura>[]) => ({
  id,
  link: id,
  publicada: '2026-12-01T12:00:00.000Z',
  tema: id,
  lecturas,
})
const veredictos = (piezas: ReturnType<typeof pieza>[]) =>
  Object.fromEntries(revisar(piezas).map((r: { id: string; veredicto: string }) => [r.id, r.veredicto]))

describe('revisar', () => {
  it('marca la que se comparte para repetir y la que nadie manda para enfriar', () => {
    expect(veredictos([pieza('buena', lectura(8000, 100)), pieza('media', lectura(1000, 4)), pieza('mala', lectura(1000, 1))])).toEqual({
      buena: 'repetir',
      media: 'normal',
      mala: 'enfriar',
    })
  })

  it('no juzga una pieza que vio muy poca gente, ni la usa para juzgar a otras', () => {
    expect(veredictos([pieza('a', lectura(1000, 5)), pieza('chica', lectura(49, 10))])).toEqual({
      a: 'sin-comparacion',
      chica: 'sin-muestra',
    })
  })

  it('nunca pide repetir una pieza sin ningún compartido ni guardado', () => {
    expect(veredictos([pieza('a', lectura(1000, 0)), pieza('b', lectura(1000, 0))])).toEqual({ a: 'normal', b: 'normal' })
  })

  it('usa la lectura más nueva aunque se haya cargado antes', () => {
    const p = pieza('a', lectura(2000, 9, '2026-12-08T12:00:00.000Z'), lectura(1000, 1, '2026-12-04T12:00:00.000Z'))
    expect(revisar([p])[0].lectura.espectadores).toBe(2000)
  })
})

describe('lecturasPendientes', () => {
  const hitos = (dia: string, ...l: ReturnType<typeof lectura>[]) =>
    lecturasPendientes([pieza('a', ...l)], new Date(dia)).map((f: { hito: string; perdida: boolean }) => [f.hito, f.perdida])

  it('no pide nada antes de las 72 h, después pide la que toca y avisa la que se perdió', () => {
    expect(hitos('2026-12-03T12:00:00Z')).toEqual([])
    expect(hitos('2026-12-04T13:00:00Z')).toEqual([['72 h', false]])
    expect(hitos('2026-12-09T12:00:00Z')).toEqual([['72 h', true], ['7 días', false]])
  })

  it('una lectura hecha a tiempo cierra su hito', () => {
    expect(hitos('2026-12-09T12:00:00Z', lectura(500, 1, '2026-12-04T13:00:00.000Z'))).toEqual([['7 días', false]])
  })
})

describe('radar', () => {
  it('compara cada reel contra la mediana de su cuenta, no en vistas totales, y deja fuera los fijados', () => {
    const r = radar([
      { cuenta: 'grande', reels: [100_000, 110_000, 120_000].map((vistas) => ({ link: `g${vistas}`, vistas })) },
      {
        cuenta: 'chica',
        reels: [
          { link: 'fijado', vistas: 900_000, fijado: true },
          { link: 'c1', vistas: 1000 },
          { link: 'c2', vistas: 1000 },
          { link: 'exito', vistas: 5000 },
        ],
      },
    ])
    expect(r.map((x: { link: string; factor: number }) => [x.link, x.factor])).toEqual([['exito', 5]])
  })

  it('una cuenta sin vistas legibles no revienta el resto', () => {
    expect(radar([{ cuenta: 'x', reels: [{ link: 'a', vistas: NaN }] }])).toEqual([])
  })
})

describe('números', () => {
  it.each([
    ['47,1 mil', 47_100],
    ['1,2 M', 1_200_000],
    ['2860', 2860],
    ['10.169', 10_169],
    ['71.5K', 71_500],
    ['178 mil', 178_000],
  ])('lee «%s» como %i', (texto, n) => expect(vistasANumero(texto)).toBe(n))

  it('lo ilegible no se vuelve cero', () => {
    expect(vistasANumero('')).toBeNaN()
    expect(vistasANumero('ver más')).toBeNaN()
  })

  it('mediana par, impar y vacía', () => {
    expect([mediana([3, 1, 2]), mediana([1, 2, 3, 10]), mediana([])]).toEqual([2, 2.5, null])
  })
})

describe('guardar', () => {
  let dir: string
  let ruta: string
  const link = 'https://www.instagram.com/reel/Dfz1NrnMAG0/'
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'rrss-metricas-'))
    ruta = path.join(dir, 'propias.json')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('registra la pieza una sola vez y le suma lecturas', () => {
    agregarPieza(link, '2026-12-01', 'tema', ruta)
    expect(() => agregarPieza(link, '2026-12-01', 'tema', ruta)).toThrow('ya está registrada')
    agregarLectura(link, lectura(500, 3), { ruta })
    expect(leerMetricas(ruta)[0].lecturas).toHaveLength(1)
  })

  it('rechaza lecturas incompletas o con números cruzados', () => {
    expect(() => validarLectura({ ...lectura(500, 1), compartidos: undefined })).toThrow('compartidos')
    expect(() => validarLectura({ ...lectura(500, 1), visualizaciones: 100 })).toThrow('cruzados')
    expect(() => agregarLectura(link, lectura(500, 1), { ruta })).toThrow('no está registrada')
  })
})
