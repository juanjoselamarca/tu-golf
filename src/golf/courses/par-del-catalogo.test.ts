import { describe, it, expect } from 'vitest'
import { paresConClaveNumerica, parDeLosHoyosDesdeElUno, parDelCatalogoPorNombreDeCancha, type HoyoDelCatalogoConRecorrido } from './par-del-catalogo'

const IDA = [4, 4, 3, 5, 4, 4, 3, 4, 5]
const VUELTA = [4, 3, 4, 4, 5, 3, 4, 4, 4]
const recorrido = (nombre: string | null, pares: number[]): HoyoDelCatalogoConRecorrido[] =>
  pares.map((par, i) => ({ recorrido: nombre, numero: i + 1, par }))
const una = (pares: number[]) => Object.fromEntries(pares.map((p, i) => [String(i + 1), p]))

describe('parDelCatalogoPorNombreDeCancha (#1059): sólo un par cierto del catálogo, nunca inventado', () => {
  it('club de 2+ recorridos y nombre sin «~»: undefined (antes tomaba los primeros 18 hoyos)', () => {
    const club = [...recorrido('Norte', IDA), ...recorrido('Sur', VUELTA), ...recorrido('Este', IDA)]
    expect(parDelCatalogoPorNombreDeCancha(club, 'Club de Golf Las Brisas', 18)).toBeUndefined()
    expect(parDelCatalogoPorNombreDeCancha(club.slice(0, 18), 'Las Brisas', 18)).toBeUndefined()
  })

  it('club de varios recorridos con la combinación tras «~»: ida + vuelta (+9)', () => {
    const club = [...recorrido('Norte', IDA), ...recorrido('Sur', VUELTA), ...recorrido('Este', IDA)]
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Sur-Norte', 18)).toEqual(una([...VUELTA, ...IDA]))
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Poniente-Norte', 18)).toBeUndefined()
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Sur-Norte', 9)).toBeUndefined()
  })

  it('combinación por igualdad normalizada, nunca por subcadena: «Oeste-Norte» toma Oeste, no Este', () => {
    const OESTE = [5, 3, 4, 4, 4, 5, 3, 4, 4]
    const club = [...recorrido('Este', IDA), ...recorrido('Oeste', OESTE), ...recorrido('Norte', VUELTA)]
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Oeste-Norte', 18)).toEqual(una([...OESTE, ...VUELTA]))
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Este-Norte', 18)).toEqual(una([...IDA, ...VUELTA]))
    // Sin acentos, mayúsculas ni espacios sobrantes; separador + o /.
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~  OÉSTE + norte ', 18)).toEqual(una([...OESTE, ...VUELTA]))
    // Una parte que no calza exacto: undefined (antes «Nor» calzaba con «Norte»).
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Oeste-Nor', 18)).toBeUndefined()
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Cancha Oeste/Cancha Norte', 18)).toBeUndefined()
  })

  it('recorridos con espacios en el nombre («Pacífico Norte»)', () => {
    const club = [...recorrido('Pacifico Norte', IDA), ...recorrido('Pacifico Sur', VUELTA), ...recorrido('Andes Pro', IDA)]
    expect(parDelCatalogoPorNombreDeCancha(club, 'Marbella ~ Pacífico Sur / Pacífico Norte', 18)).toEqual(una([...VUELTA, ...IDA]))
  })

  it('separadores –, —, & y combinación por espacios (sólo si son 2 palabras que calzan exacto)', () => {
    const club = [...recorrido('Norte', IDA), ...recorrido('Sur', VUELTA), ...recorrido('Este', IDA)]
    for (const combo of ['Norte – Sur', 'Norte—Sur', 'Norte & Sur', 'Norte Sur', ' norte   SUR ']) {
      expect(parDelCatalogoPorNombreDeCancha(club, `Las Brisas ~ ${combo}`, 18), combo).toEqual(una([...IDA, ...VUELTA]))
    }
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Norte Sur Este', 18)).toBeUndefined()
    expect(parDelCatalogoPorNombreDeCancha(club, 'Las Brisas ~ Norte-Sur-Este', 18)).toBeUndefined()
    const marbella = [...recorrido('Pacifico Norte', IDA), ...recorrido('Pacifico Sur', VUELTA), ...recorrido('Andes Pro', IDA)]
    expect(parDelCatalogoPorNombreDeCancha(marbella, 'Marbella ~ Pacifico Norte', 18)).toBeUndefined()
    expect(parDelCatalogoPorNombreDeCancha(marbella, 'Marbella ~ Pacífico Norte – Andes Pro', 18)).toEqual(una([...IDA, ...IDA]))
  })

  it('combinación: la ida y la vuelta tienen que ser de 9 hoyos con números únicos en 1..9', () => {
    const norte = recorrido('Norte', IDA)
    const sur10a18 = VUELTA.map((par, i) => ({ recorrido: 'Sur', numero: i + 10, par }))
    expect(parDelCatalogoPorNombreDeCancha([...norte, ...sur10a18], 'X ~ Norte-Sur', 18)).toBeUndefined()
    const surCorto = recorrido('Sur', VUELTA.slice(0, 8))
    expect(parDelCatalogoPorNombreDeCancha([...norte, ...surCorto], 'X ~ Norte-Sur', 18)).toBeUndefined()
    const surRepetido = [...recorrido('Sur', VUELTA.slice(0, 8)), { recorrido: 'Sur', numero: 3, par: 4 }]
    expect(parDelCatalogoPorNombreDeCancha([...norte, ...surRepetido], 'X ~ Norte-Sur', 18)).toBeUndefined()
  })

  it('Garmin y foto: sin un par cierto del catálogo nunca inventan uno', () => {
    expect(parDelCatalogoPorNombreDeCancha([], 'Cancha desconocida', 18)).toBeUndefined()
    expect(paresConClaveNumerica(undefined)).toBeUndefined()
    expect(paresConClaveNumerica({ '1': 4, '10': 3 })).toEqual({ 1: 4, 10: 3 })
  })

  it('club de un recorrido: su par por número', () => {
    expect(parDelCatalogoPorNombreDeCancha(recorrido(null, [...IDA, ...VUELTA]), 'C.G. Los Leones', 18)).toEqual(una([...IDA, ...VUELTA]))
    expect(parDelCatalogoPorNombreDeCancha(recorrido(null, [...IDA, ...VUELTA]), 'C.G. Los Leones', 9)).toEqual(una([...IDA, ...VUELTA]))
  })

  it('números de hoyo repetidos (mismo criterio que catalogoPorHoyo): par vacío', () => {
    const repetidos = [...recorrido(null, [...IDA, ...VUELTA]), { recorrido: null, numero: 7, par: 5 }]
    expect(parDelCatalogoPorNombreDeCancha(repetidos, 'C.G. Los Leones', 18)).toBeUndefined()
    // Un recorrido con nombre + filas sin recorrido cae en el camino de un recorrido: repetidos → vacío.
    const mezclado = [...recorrido(null, [...IDA, ...VUELTA]), ...recorrido('Norte', IDA)]
    expect(parDelCatalogoPorNombreDeCancha(mezclado, 'C.G. Los Leones', 18)).toBeUndefined()
  })

  it('sin hoyos o con menos hoyos que los jugados: undefined', () => {
    expect(parDelCatalogoPorNombreDeCancha([], 'X', 18)).toBeUndefined()
    expect(parDelCatalogoPorNombreDeCancha(recorrido(null, IDA), 'X', 18)).toBeUndefined()
  })
})

describe('parDeLosHoyosDesdeElUno (#1059): la reconstrucción por colores sólo recibe un par 1..N completo', () => {
  const IDA9 = [4, 4, 3, 5, 4, 3, 4, 4, 5]

  it('ficha de 9 numerada 10..18: no hay par en 1..9, va undefined (no «?? 4»)', () => {
    const ficha = IDA9.map((par, i) => ({ recorrido: null, numero: i + 10, par }))
    const delCatalogo = parDelCatalogoPorNombreDeCancha(ficha, 'Club de nueve', 9)
    expect(delCatalogo).toEqual(Object.fromEntries(IDA9.map((p, i) => [String(i + 10), p])))
    expect(parDeLosHoyosDesdeElUno(delCatalogo, 9)).toBeUndefined()
  })

  it('cancha de 18 jugada a 9: recorta a 1..9, como lo que se guardaba antes', () => {
    const par18 = Object.fromEntries([...IDA9, ...IDA9].map((p, i) => [String(i + 1), p]))
    expect(parDeLosHoyosDesdeElUno(par18, 9)).toEqual(Object.fromEntries(IDA9.map((p, i) => [String(i + 1), p])))
    expect(parDeLosHoyosDesdeElUno(par18, 18)).toEqual(par18)
  })

  it('un hoyo sin par válido, sin par o sin hoyos: undefined', () => {
    expect(parDeLosHoyosDesdeElUno({ ...Object.fromEntries(IDA9.map((p, i) => [String(i + 1), p])), '5': 0 }, 9)).toBeUndefined()
    expect(parDeLosHoyosDesdeElUno(undefined, 9)).toBeUndefined()
    expect(parDeLosHoyosDesdeElUno({ '1': 4 }, 0)).toBeUndefined()
  })
})
