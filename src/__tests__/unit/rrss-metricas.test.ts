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
const piezaDel = (id: string, dia: string, ...lecturas: ReturnType<typeof lectura>[]) => ({
  id,
  link: id,
  publicada: `${dia}T12:00:00.000Z`,
  tema: id,
  lecturas,
})
type Pieza = ReturnType<typeof piezaDel>
const pieza = (id: string, ...lecturas: ReturnType<typeof lectura>[]) => piezaDel(id, '2026-12-01', ...lecturas)
const veredictos = (piezas: Pieza[]) =>
  Object.fromEntries(revisar(piezas).map((r: { id: string; veredicto: string }) => [r.id, r.veredicto]))
/** Lectura a los `dias` de publicada una pieza del `dia`. */
const a = (dia: string, dias: number, espectadores: number, senales: number) =>
  lectura(espectadores, senales, new Date(Date.parse(`${dia}T12:00:00.000Z`) + dias * 86_400_000).toISOString())

describe('revisar', () => {
  it('compara cada pieza contra la primera mientras haya menos de 3 anteriores', () => {
    expect(
      veredictos([
        piezaDel('p1', '2026-11-01', a('2026-11-01', 7, 1000, 10)),
        piezaDel('buena', '2026-11-10', a('2026-11-10', 7, 1000, 25)),
        piezaDel('mala', '2026-11-20', a('2026-11-20', 7, 1000, 2)),
      ]),
    ).toEqual({ p1: 'sin-comparacion', buena: 'repetir', mala: 'enfriar' })
  })

  it('con 3 o más anteriores usa su mediana, y nunca las piezas posteriores', () => {
    const dias = ['2026-11-01', '2026-11-05', '2026-11-09', '2026-11-13']
    const senales = [40, 4, 5, 6]
    const piezas = dias.map((d, i) => piezaDel(`p${i}`, d, a(d, 7, 1000, senales[i])))
    // p3 (6) contra la mediana de p0, p1, p2 (5): normal. p1 (4) solo contra p0 (40): enfriar, sin mirar a p2 ni p3.
    expect(veredictos(piezas)).toMatchObject({ p1: 'enfriar', p3: 'normal' })
  })

  it('no juzga una pieza que vio muy poca gente, ni la usa para juzgar a otras', () => {
    expect(veredictos([piezaDel('chica', '2026-11-01', a('2026-11-01', 7, 49, 10)), piezaDel('b', '2026-11-10', a('2026-11-10', 7, 1000, 5))])).toEqual({
      chica: 'sin-muestra',
      b: 'sin-comparacion',
    })
  })

  it('nunca pide repetir una pieza sin ningún compartido ni guardado', () => {
    expect(veredictos([piezaDel('a', '2026-11-01', a('2026-11-01', 7, 1000, 0)), piezaDel('b', '2026-11-10', a('2026-11-10', 7, 1000, 0))])).toEqual({
      a: 'sin-comparacion',
      b: 'normal',
    })
  })

  it('compara con la lectura de 7 días aunque después haya una más nueva', () => {
    const p = piezaDel('a', '2026-11-01', a('2026-11-01', 30, 9000, 1), a('2026-11-01', 7, 2000, 9))
    const [r] = revisar([p])
    expect(r.lectura.espectadores).toBe(2000)
    expect(r.fueraDeHito).toBe(false)
  })

  it('avisa cuando la base se armó con piezas sin lectura de 7 días', () => {
    const r = revisar([
      piezaDel('vieja', '2026-11-01', a('2026-11-01', 30, 1000, 10)),
      piezaDel('nueva', '2026-12-01', a('2026-12-01', 7, 1000, 10)),
    ]).find((x: { id: string }) => x.id === 'nueva')
    expect(r.fueraDeHito).toBe(false)
    expect(r.baseFueraDeHito).toBe(true)
    const ok = revisar([
      piezaDel('vieja', '2026-11-01', a('2026-11-01', 7, 1000, 10)),
      piezaDel('nueva', '2026-12-01', a('2026-12-01', 7, 1000, 10)),
    ]).find((x: { id: string }) => x.id === 'nueva')
    expect(ok.baseFueraDeHito).toBe(false)
  })

  it('sin lectura de 7 días usa la más nueva y la marca como no comparable', () => {
    const p = pieza('a', lectura(2000, 9, '2026-12-28T12:00:00.000Z'), lectura(1000, 1, '2026-12-04T12:00:00.000Z'))
    const [r] = revisar([p])
    expect(r.lectura.espectadores).toBe(2000)
    expect(r.fueraDeHito).toBe(true)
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

  it('una lectura perdida se avisa una semana y después queda como vieja', () => {
    const viejas = (dia: string) =>
      lecturasPendientes([pieza('a')], new Date(dia)).filter((f: { vieja: boolean }) => f.vieja).map((f: { hito: string }) => f.hito)
    expect(viejas('2026-12-12T12:00:00Z')).toEqual([])
    expect(viejas('2026-12-14T12:00:00Z')).toEqual(['72 h'])
    expect(viejas('2026-12-19T12:00:00Z')).toEqual(['72 h', '7 días'])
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
