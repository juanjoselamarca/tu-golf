import { describe, it, expect } from 'vitest'
import { parDeGarminDesdeCatalogo, type HoyoDelCatalogoGarmin } from './par-garmin'

const IDA = [4, 4, 3, 5, 4, 4, 3, 4, 5]
const VUELTA = [4, 3, 4, 4, 5, 3, 4, 4, 4]
const recorrido = (nombre: string | null, pares: number[]): HoyoDelCatalogoGarmin[] =>
  pares.map((par, i) => ({ recorrido: nombre, numero: i + 1, par }))
const una = (pares: number[]) => Object.fromEntries(pares.map((p, i) => [String(i + 1), p]))

describe('parDeGarminDesdeCatalogo (#1059): sólo un par cierto del catálogo, nunca inventado', () => {
  it('club de 2+ recorridos y nombre sin «~»: undefined (antes tomaba los primeros 18 hoyos)', () => {
    const club = [...recorrido('Norte', IDA), ...recorrido('Sur', VUELTA), ...recorrido('Este', IDA)]
    expect(parDeGarminDesdeCatalogo(club, 'Club de Golf Las Brisas', 18)).toBeUndefined()
    expect(parDeGarminDesdeCatalogo(club.slice(0, 18), 'Las Brisas', 18)).toBeUndefined()
  })

  it('club de varios recorridos con la combinación tras «~»: ida + vuelta (+9)', () => {
    const club = [...recorrido('Norte', IDA), ...recorrido('Sur', VUELTA), ...recorrido('Este', IDA)]
    expect(parDeGarminDesdeCatalogo(club, 'Las Brisas ~ Sur-Norte', 18)).toEqual(una([...VUELTA, ...IDA]))
    expect(parDeGarminDesdeCatalogo(club, 'Las Brisas ~ Poniente-Norte', 18)).toBeUndefined()
    expect(parDeGarminDesdeCatalogo(club, 'Las Brisas ~ Sur-Norte', 9)).toBeUndefined()
  })

  it('combinación por igualdad normalizada, nunca por subcadena: «Oeste-Norte» toma Oeste, no Este', () => {
    const OESTE = [5, 3, 4, 4, 4, 5, 3, 4, 4]
    const club = [...recorrido('Este', IDA), ...recorrido('Oeste', OESTE), ...recorrido('Norte', VUELTA)]
    expect(parDeGarminDesdeCatalogo(club, 'Las Brisas ~ Oeste-Norte', 18)).toEqual(una([...OESTE, ...VUELTA]))
    expect(parDeGarminDesdeCatalogo(club, 'Las Brisas ~ Este-Norte', 18)).toEqual(una([...IDA, ...VUELTA]))
    // Sin acentos, mayúsculas ni espacios sobrantes; separador + o /.
    expect(parDeGarminDesdeCatalogo(club, 'Las Brisas ~  OÉSTE + norte ', 18)).toEqual(una([...OESTE, ...VUELTA]))
    // Una parte que no calza exacto: undefined (antes «Nor» calzaba con «Norte»).
    expect(parDeGarminDesdeCatalogo(club, 'Las Brisas ~ Oeste-Nor', 18)).toBeUndefined()
    expect(parDeGarminDesdeCatalogo(club, 'Las Brisas ~ Cancha Oeste/Cancha Norte', 18)).toBeUndefined()
  })

  it('recorridos con espacios en el nombre («Pacífico Norte»)', () => {
    const club = [...recorrido('Pacifico Norte', IDA), ...recorrido('Pacifico Sur', VUELTA), ...recorrido('Andes Pro', IDA)]
    expect(parDeGarminDesdeCatalogo(club, 'Marbella ~ Pacífico Sur / Pacífico Norte', 18)).toEqual(una([...VUELTA, ...IDA]))
  })

  it('club de un recorrido: su par por número', () => {
    expect(parDeGarminDesdeCatalogo(recorrido(null, [...IDA, ...VUELTA]), 'C.G. Los Leones', 18)).toEqual(una([...IDA, ...VUELTA]))
    expect(parDeGarminDesdeCatalogo(recorrido(null, [...IDA, ...VUELTA]), 'C.G. Los Leones', 9)).toEqual(una([...IDA, ...VUELTA]))
  })

  it('números de hoyo repetidos (mismo criterio que catalogoPorHoyo): par vacío', () => {
    const repetidos = [...recorrido(null, [...IDA, ...VUELTA]), { recorrido: null, numero: 7, par: 5 }]
    expect(parDeGarminDesdeCatalogo(repetidos, 'C.G. Los Leones', 18)).toBeUndefined()
    // Un recorrido con nombre + filas sin recorrido cae en el camino de un recorrido: repetidos → vacío.
    const mezclado = [...recorrido(null, [...IDA, ...VUELTA]), ...recorrido('Norte', IDA)]
    expect(parDeGarminDesdeCatalogo(mezclado, 'C.G. Los Leones', 18)).toBeUndefined()
  })

  it('sin hoyos o con menos hoyos que los jugados: undefined', () => {
    expect(parDeGarminDesdeCatalogo([], 'X', 18)).toBeUndefined()
    expect(parDeGarminDesdeCatalogo(recorrido(null, IDA), 'X', 18)).toBeUndefined()
  })
})
