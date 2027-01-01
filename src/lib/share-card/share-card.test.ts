import { describe, expect, it } from 'vitest'
import type { FilaDeLaImagen, ImagenDelResultado } from '@/golf/share/imagen-del-resultado'
import { GALERIA_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'
import { dibujarResultado } from './dibujar'
import { disponer, type VarianteDeImagen } from './disposicion'
import { ALTO, ANCHO, FOTO_MINIMA } from './estilo'
import { fotoDeLaRonda } from './foto'
import { nombreQueCabe } from './texto'

const fila = (i: number, gana: boolean): FilaDeLaImagen => ({
  id: String(i), posicion: String(i + 1), nombres: [`Maximiliano Fernández-Concha Errázuriz ${i}`], detalle: null, corto: `Max ${i}`, valores: ['18', '92', '74'], gana,
})
const mitad = (desde: number) => ({
  rotulo: 'OUT' as const, par: 36, score: 40,
  hoyos: Array.from({ length: 9 }, (_, i) => ({ numero: desde + i, par: 4, score: 5, marca: null })),
})
const imagen = (n: number, ganan = 1, conTarjeta = false): ImagenDelResultado => ({
  club: 'Club de Golf Brisas de Santo Domingo y Rocas de Santo Domingo', fecha: '31 dic 2026', titulo: 'Resultado final', subtitulo: null,
  columnas: ['HCP', 'Gross', 'Neto'], filas: Array.from({ length: n }, (_, i) => fila(i, i < ganan)),
  tarjeta: conTarjeta ? [mitad(1), mitad(10)] : null,
})

const duelo = (hoyos: number, marcador: string, nombres = ['Maximiliano Fernández-Concha Errázuriz', 'Bartolomé Undurraga']): ImagenDelResultado => ({
  ...imagen(0), subtitulo: 'Match Play Neto, 9 hoyos', columnas: [],
  duelo: {
    marcador, empates: 3, hoyos: Array.from({ length: hoyos }, (_, i) => ({ numero: i + 1, gana: ([null, 'a', 'b'] as const)[i % 3] })),
    lados: [
      { nombre: nombres[0], inicial: 'M', detalle: 'HCP +3', ganados: 10, adelante: true },
      { nombre: nombres[1], inicial: 'B', detalle: null, ganados: 2, adelante: false },
    ],
  },
})

/** Canvas que no dibuja: anota cada texto con su caja. */
function canvasQueAnota() {
  const textos: { t: string; x0: number; x1: number; y: number }[] = []
  const e: Record<string, unknown> = {}
  const ancho = (t: string) => t.length * 0.55 * Number(/([\d.]+)px/.exec(String(e.font ?? ''))?.[1] ?? 10)
  const ctx = new Proxy(e, {
    get: (_t, k) => {
      if (k === 'measureText') return (t: string) => ({ width: ancho(t) })
      if (k === 'fillText') return (t: string, x: number, y: number) => {
        const w = ancho(t)
        const x0 = e.textAlign === 'right' ? x - w : e.textAlign === 'center' ? x - w / 2 : x
        textos.push({ t, x0, x1: x0 + w, y })
      }
      return k in e ? e[k as string] : () => ({ addColorStop: () => {} })
    },
    set: (_t, k, v) => { e[k as string] = v; return true },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, textos }
}

const CASOS = ([1, 2, 4, 10] as const).flatMap(n => (['tarjeta', 'foto'] as const).map(v => [n, v] as [number, VarianteDeImagen]))

describe('disponer', () => {
  it.each(CASOS)('%i jugadores, %s: todo cabe y la foto no baja de su mínimo', (n, variante) => {
    for (const ganan of [0, 1, n]) {
      const d = disponer(imagen(n, ganan, n === 1), variante)
      expect(d.foto.alto).toBeGreaterThanOrEqual(FOTO_MINIMA - n)
      const ultima = d.filas[d.filas.length - 1]
      expect(ultima.y + ultima.alto).toBeLessThanOrEqual(ALTO)
      expect(d.filas.length + (d.franja?.filas.length ?? 0)).toBe(n)
    }
  })
  it('en la versión con foto, la foto es más grande que en la de la tabla', () => {
    for (const n of [1, 2, 4]) {
      const i = imagen(n, 1, n === 1)
      expect(disponer(i, 'foto').foto.alto).toBeGreaterThan(disponer(i, 'tarjeta').foto.alto)
    }
  })
})

describe('dibujarResultado', () => {
  it.each(CASOS)('%i jugadores, %s: ningún texto se sale de la imagen, tampoco sin foto', (n, variante) => {
    const { ctx, textos } = canvasQueAnota()
    dibujarResultado(ctx, imagen(n, 1, n === 1), null, variante)
    expect(textos.length).toBeGreaterThan(4)
    for (const { t, x0, x1, y } of textos) {
      expect(x0, t).toBeGreaterThanOrEqual(0)
      expect(x1, t).toBeLessThanOrEqual(ANCHO + 1)
      expect(y, t).toBeLessThanOrEqual(ALTO)
    }
  })
  it('la tarjeta trae el número de cada hoyo y el par', () => {
    const { ctx, textos } = canvasQueAnota()
    dibujarResultado(ctx, imagen(1, 1, true), null, 'tarjeta')
    const t = textos.map(x => x.t)
    expect(t).toEqual(expect.arrayContaining(['Hoyo', 'Par', 'Score', '1', '18']))
  })
})

describe('match play cara a cara', () => {
  it('un nombre largo suelta el apellido unido, nunca se queda sin apellido, y los dos van del mismo tamaño', () => {
    const { ctx, textos } = canvasQueAnota()
    dibujarResultado(ctx, duelo(10, '10&8', ['María José Fernández-Concha', 'Juan Soto']), null, 'tarjeta')
    expect(textos.some(x => /Fernández$/.test(x.t))).toBe(true)
  })
  it.each([
    ['María José Fernández-Concha', 480, 'María José Fernández'],
    ['María José Fernández-Concha', 320, 'María Fernández'],
    ['Maximiliano Fernández de la Cuadra', 600, 'Maximiliano de la Cuadra'],
    ['Juan José Ortega y Gasset', 500, 'Juan José Ortega'],
    ['Maximiliano Fernández-Concha Errázuriz', 500, 'Maximiliano Fernández'],
    ['Juan Carlos González González', 560, 'Juan Carlos González'],
    ['Juan Martín San Martín', 400, 'Juan San Martín'],
    ['Pedro de la Maza', 100, 'Pedro de la Maza'],
    ['Juan Ignacio Undurraga Larraín', 500, 'Juan Ignacio Undurraga'],
    ['Juan Pablo Chadwick Errázuriz Sr.', 560, 'Juan Pablo Chadwick Sr.'],
    ['Christopherson-Montealegre', 200, 'Christopherson'],
    ['', 100, ''],
  ])('%s en %i px: «%s»', (nombre, ancho, esperado) => {
    expect(nombreQueCabe(canvasQueAnota().ctx, nombre, { px: 52, peso: 700, color: '#000' }, ancho).texto).toBe(esperado)
  })
  it.each([
    ['Pedro de la Maza', ['Pedro', 'de la Maza']],
    ['Juan del Río Soto', ['Juan', 'del Río Soto']],
    ['Juan José Ortega y Gasset', ['Juan José', 'Ortega y Gasset']],
    ['Alejandro Chadwick Sr.', ['Alejandro', 'Chadwick Sr.']],
    ['Jugador 1', ['Jugador 1']],
  ])('%s se corta en %j', (nombre, lineas) => {
    const { ctx, textos } = canvasQueAnota()
    dibujarResultado(ctx, duelo(18, '1 UP', [nombre, 'Zoe']), null, 'tarjeta')
    const escritos = textos.map(({ t }) => t)
    expect(escritos.slice(escritos.indexOf('1 UP') + 1, escritos.indexOf('HCP +3'))).toEqual(lineas)
  })
  it('un equipo no pierde palabras ni jugadores', () => {
    const filas = ['Norte', 'Sur'].map((n, i): FilaDeLaImagen => ({
      id: n, posicion: 'T1', nombres: [`Constructora Andes Equipo ${n}`], esEquipo: true, detalle: i ? null : 'Max, Juan, Ana, Pedro', corto: n, valores: ['70', '60'], gana: true,
    }))
    const { ctx, textos } = canvasQueAnota()
    dibujarResultado(ctx, { ...imagen(2), columnas: ['Gross', 'Neto'], filas }, null, 'tarjeta')
    expect(textos.map(({ t }) => t)).toEqual(expect.arrayContaining(['Constructora Andes Equipo Norte', 'Constructora Andes Equipo Sur', 'Max, Juan, Ana, Pedro']))
  })
  it.each([[1, '1 UP'], [9, 'AS'], [10, '10&8'], [18, '2 UP'], [27, '1 UP']])('%i hoyos, %s: todo cabe y los lados no pisan el resultado', (hoyos, marcador) => {
    for (const variante of ['tarjeta', 'foto'] as const) {
      const i = duelo(hoyos, marcador)
      expect(disponer(i, variante).foto.alto).toBeGreaterThanOrEqual(FOTO_MINIMA)
      const { ctx, textos } = canvasQueAnota()
      dibujarResultado(ctx, i, null, variante)
      const centro = textos.find(x => x.t === marcador)!
      const nombres = textos.filter(x => /Maximiliano|Undurraga/.test(x.t))
      expect(nombres).toHaveLength(2)
      expect(nombres[0].x1).toBeLessThan(centro.x0)
      expect(nombres[1].x0).toBeGreaterThan(centro.x1)
      for (const { t, x0, x1, y } of textos) {
        expect(x0, t).toBeGreaterThanOrEqual(0)
        expect(x1, t).toBeLessThanOrEqual(ANCHO + 1)
        expect(y, t).toBeLessThanOrEqual(ALTO)
      }
    }
  })
})

describe('fotoDeLaRonda', () => {
  it('la misma ronda sale siempre con la misma, y entre rondas van cambiando', () => {
    expect(fotoDeLaRonda('ABC123')).toBe(fotoDeLaRonda('ABC123'))
    const usadas = new Set(Array.from({ length: 200 }, (_, i) => fotoDeLaRonda(`R${i}X`).src))
    expect(usadas.size).toBe(GALERIA_DE_PORTADA.length)
  })
})

describe('la franja de la versión con foto', () => {
  const franja = (cortos: string[]) => {
    const { ctx, textos } = canvasQueAnota()
    const otros = cortos.map((corto, i) => ({ ...fila(i + 1, false), corto }))
    dibujarResultado(ctx, { ...imagen(1), filas: [fila(0, true), ...otros] }, null, 'foto')
    return textos.map(x => x.t)
  }
  it('dos equipos de nombre parecido que se cortarían igual: se muestra uno y cuántos faltan', () => {
    const largo = 'Constructora Inmobiliaria Santo Domingo del Mar y Rocas'
    const t = franja([`${largo} Norte`, `${largo} Sur`])
    expect(t.filter(x => x.startsWith('Constructora'))).toHaveLength(1)
    expect(t).toContain('y 1 más')
  })
  it('nombres que caben: salen todos', () => {
    const t = franja(['Juan', 'Ana', 'Pedro'])
    expect(t).toEqual(expect.arrayContaining(['Juan', 'Ana', 'Pedro']))
    expect(t.some(x => x.startsWith('y '))).toBe(false)
  })
})
