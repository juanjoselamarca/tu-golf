import { describe, it, expect } from 'vitest'
import {
  formaDeLaRonda,
  salidaValidaDeLaRonda,
  esMultiRecorrido,
  PRIMER_HOYO_DEL_BACK_9,
  recorridosDeLaRonda,
  nuevesQueFaltan,
  tocarNueve,
  completarNueves,
  tramosDeLaRonda,
  rotuloDelTramo,
  type EleccionDeRonda,
} from './forma-de-la-ronda'
import type { CourseLoop } from '@/lib/data/ronda-libre-nueva'

const NORTE: CourseLoop = { recorrido: 'Norte', holes: 9, par: 36 }
const SUR: CourseLoop = { recorrido: 'Sur', holes: 9, par: 36 }
const ESTE: CourseLoop = { recorrido: 'Este', holes: 9, par: 35 }

function eleccion(over: Partial<EleccionDeRonda> = {}): EleccionDeRonda {
  return {
    loops: [],
    loopsElegidos: [],
    hoyosElegidos: 18,
    mitad: 'front',
    shotgun: false,
    hoyoShotgun: 1,
    ...over,
  }
}

describe('esMultiRecorrido', () => {
  it('una cancha con menos de dos recorridos no ofrece elegir', () => {
    expect(esMultiRecorrido([])).toBe(false)
    expect(esMultiRecorrido([NORTE])).toBe(false)
  })

  it('dos o más recorridos sí', () => {
    expect(esMultiRecorrido([NORTE, SUR])).toBe(true)
    expect(esMultiRecorrido([NORTE, SUR, ESTE])).toBe(true)
  })
})

describe('formaDeLaRonda — cancha simple', () => {
  it('ronda completa: 18 hoyos desde el 1', () => {
    expect(formaDeLaRonda(eleccion())).toEqual({
      holes: 18,
      hoyoInicio: 1,
      esMultiRecorrido: false,
    })
  })

  it('front 9 arranca en el hoyo 1', () => {
    const forma = formaDeLaRonda(eleccion({ hoyosElegidos: 9, mitad: 'front' }))
    expect(forma).toEqual({ holes: 9, hoyoInicio: 1, esMultiRecorrido: false })
  })

  it('back 9 arranca en el hoyo 10 — es dato de scoring, no cosmética', () => {
    const forma = formaDeLaRonda(eleccion({ hoyosElegidos: 9, mitad: 'back' }))
    expect(forma).toEqual({
      holes: 9,
      hoyoInicio: PRIMER_HOYO_DEL_BACK_9,
      esMultiRecorrido: false,
    })
  })

  it('el shotgun mueve el arranque de una ronda de 18', () => {
    const forma = formaDeLaRonda(eleccion({ shotgun: true, hoyoShotgun: 7 }))
    expect(forma.hoyoInicio).toBe(7)
  })

  it('sin shotgun el hoyo elegido se ignora', () => {
    const forma = formaDeLaRonda(eleccion({ shotgun: false, hoyoShotgun: 7 }))
    expect(forma.hoyoInicio).toBe(1)
  })

  it('un shotgun colado en media ronda NO pisa el front/back', () => {
    // El front/back ya define el arranque. Si el shotgun ganara, un back 9
    // arrancaría en un hoyo que no pertenece a la mitad que se juega.
    const forma = formaDeLaRonda(
      eleccion({ hoyosElegidos: 9, mitad: 'back', shotgun: true, hoyoShotgun: 4 }),
    )
    expect(forma.hoyoInicio).toBe(PRIMER_HOYO_DEL_BACK_9)
  })
})

describe('formaDeLaRonda — multi-recorrido', () => {
  const loops = [NORTE, SUR, ESTE]

  it('los hoyos salen de la SUMA de los recorridos elegidos, no del botón 18/9', () => {
    const forma = formaDeLaRonda(
      eleccion({ loops, loopsElegidos: ['Norte', 'Sur'], hoyosElegidos: 9 }),
    )
    expect(forma).toEqual({ holes: 18, hoyoInicio: 1, esMultiRecorrido: true })
  })

  it('un recorrido de 18 hoyos aporta sus 18', () => {
    const completo: CourseLoop = { recorrido: 'Championship', holes: 18, par: 72 }
    const forma = formaDeLaRonda(
      eleccion({ loops: [completo, NORTE], loopsElegidos: ['Championship'] }),
    )
    expect(forma.holes).toBe(18)
  })

  it('un recorrido sin cantidad de hoyos cuenta como 9', () => {
    const sinHoyos = { recorrido: 'Mystery', holes: 0, par: 36 } as CourseLoop
    const forma = formaDeLaRonda(
      eleccion({ loops: [sinHoyos, NORTE], loopsElegidos: ['Fantasma'] }),
    )
    expect(forma.holes).toBe(9)
  })

  it('sin recorridos elegidos cae al botón 18/9', () => {
    const forma = formaDeLaRonda(eleccion({ loops, loopsElegidos: [], hoyosElegidos: 18 }))
    expect(forma.holes).toBe(18)
  })

  it('el shotgun también aplica en multi-recorrido', () => {
    const forma = formaDeLaRonda(
      eleccion({ loops, loopsElegidos: ['Norte', 'Sur'], shotgun: true, hoyoShotgun: 12 }),
    )
    expect(forma.hoyoInicio).toBe(12)
  })

  it('el front/back NO aplica en multi-recorrido: los recorridos ya lo definen', () => {
    const forma = formaDeLaRonda(
      eleccion({ loops, loopsElegidos: ['Norte', 'Sur'], mitad: 'back' }),
    )
    expect(forma.hoyoInicio).toBe(1)
  })
})

describe('salidaValidaDeLaRonda', () => {
  it('media ronda en cancha simple: solo el 1 o el 10', () => {
    expect(salidaValidaDeLaRonda(9, 1)).toBe(true)
    expect(salidaValidaDeLaRonda(9, 10)).toBe(true)
    expect(salidaValidaDeLaRonda(9, 5)).toBe(false)
    expect(salidaValidaDeLaRonda(9, 18, [])).toBe(false)
  })

  it('18 hoyos (shotgun) y multi-recorrido no se restringen', () => {
    expect(salidaValidaDeLaRonda(18, 5)).toBe(true)
    expect(salidaValidaDeLaRonda(9, 5, ['Norte'])).toBe(true)
  })
})

describe('nueves de una cancha de recorridos', () => {
  const loops = [NORTE, SUR, ESTE]

  it('con 9 hoyos se juega el primero elegido, aunque la cancha haya precargado dos', () => {
    expect(recorridosDeLaRonda(loops, ['Norte', 'Sur'], 9)).toEqual(['Norte'])
    expect(nuevesQueFaltan(loops, ['Norte', 'Sur'], 9)).toBe(0)
  })

  it('con 18 se juegan dos, en el orden elegido; con uno solo falta el segundo', () => {
    expect(recorridosDeLaRonda(loops, ['Este', 'Norte'], 18)).toEqual(['Este', 'Norte'])
    expect(nuevesQueFaltan(loops, ['Este'], 18)).toBe(1)
    expect(nuevesQueFaltan(loops, [], 18)).toBe(2)
  })

  it('descarta un recorrido que la cancha no tiene o repetido', () => {
    expect(recorridosDeLaRonda(loops, ['Oeste', 'Sur', 'Sur', 'Este'], 18)).toEqual(['Sur', 'Este'])
  })

  it('cancha simple: no hay nueves que elegir', () => {
    expect(recorridosDeLaRonda([NORTE], ['Norte'], 9)).toEqual([])
    expect(nuevesQueFaltan([], [], 18)).toBe(0)
  })

  it('tocar con 18: en orden, tocar uno elegido lo saca, uno nuevo con dos elegidos reemplaza al segundo', () => {
    expect(tocarNueve([], 'Sur', 18)).toEqual(['Sur'])
    expect(tocarNueve(['Sur'], 'Norte', 18)).toEqual(['Sur', 'Norte'])
    expect(tocarNueve(['Sur', 'Norte'], 'Sur', 18)).toEqual(['Norte'])
    expect(tocarNueve(['Sur', 'Norte'], 'Este', 18)).toEqual(['Sur', 'Este'])
  })

  it('tocar con 9: es ese nueve', () => {
    expect(tocarNueve(['Norte', 'Sur'], 'Este', 9)).toEqual(['Este'])
  })

  it('de 9 a 18: el nueve elegido queda primero y se suma el siguiente del catálogo', () => {
    expect(completarNueves(loops, ['Este'])).toEqual(['Este', 'Norte'])
    expect(completarNueves(loops, ['Norte', 'Sur'])).toEqual(['Norte', 'Sur'])
    expect(completarNueves(loops, [])).toEqual(['Norte', 'Sur'])
  })

  it('la forma suma los hoyos de los nueves que se juegan', () => {
    const r = formaDeLaRonda(eleccion({ loops, loopsElegidos: recorridosDeLaRonda(loops, ['Sur', 'Norte'], 9), hoyosElegidos: 9 }))
    expect(r.holes).toBe(9)
  })
})

describe('tramosDeLaRonda', () => {
  const rotulos = (...args: Parameters<typeof tramosDeLaRonda>) => tramosDeLaRonda(...args).map(t => [t.recorrido, rotuloDelTramo(t)])

  it('cancha simple: los hoyos de a nueve, sin nombre', () => {
    expect(rotulos([], [], 18)).toEqual([[null, '1 al 9'], [null, '10 al 18']])
    expect(rotulos([], [], 9)).toEqual([[null, '1 al 9']])
  })

  it('cancha de recorridos: en el orden en que se juegan, no el del catálogo', () => {
    expect(rotulos([NORTE, SUR, ESTE], ['Este', 'Norte'], 18)).toEqual([['Este', '1 al 9'], ['Norte', '10 al 18']])
    expect(rotulos([NORTE, SUR, ESTE], ['Sur'], 9)).toEqual([['Sur', '1 al 9']])
  })

  it('sin nueves elegidos todavía, los hoyos de la ronda', () => {
    expect(rotulos([NORTE, SUR, ESTE], [], 18)).toEqual([[null, '1 al 9'], [null, '10 al 18']])
  })
})
