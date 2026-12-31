// A quién anota el scorer y en qué hoyo: al abrir, y al recargar la ronda con el scorer abierto (Opus PR2 v4).
import { describe, expect, it } from 'vitest'
import { seleccionDelScorer } from './seleccion-del-scorer'

const A = { id: 'a', user_id: null }
const B = { id: 'b', user_id: 'ub' }
const C = { id: 'c', user_id: null }
const base = {
  jugadores: [A, B], hoyoInicio: 1, holes: 18,
  scores: { a: { 1: 4, 2: 5 }, b: { 1: 4, 2: 4, 3: 5, 4: 3 } } as Record<string, Record<number, number>>,
  jugadorParam: null, authUserId: null, anterior: null,
}

describe('seleccionDelScorer — al abrir', () => {
  it('varios jugadores sin elegir: selector, con los datos del primero cargados', () => {
    expect(seleccionDelScorer(base)).toEqual({ seleccionado: null, activo: 'a', hoyo: null, fueraDe: null })
  })
  it('?jugador= o la cuenta del jugador: lo fija y lo deja en su primer hoyo sin golpes', () => {
    expect(seleccionDelScorer({ ...base, jugadorParam: 'b' })).toEqual({ seleccionado: 'b', activo: 'b', hoyo: 5, fueraDe: null })
    expect(seleccionDelScorer({ ...base, authUserId: 'ub' })).toEqual({ seleccionado: 'b', activo: 'b', hoyo: 5, fueraDe: null })
  })
  it('un solo jugador: lo fija', () => {
    expect(seleccionDelScorer({ ...base, jugadores: [A] })).toEqual({ seleccionado: 'a', activo: 'a', hoyo: 3, fueraDe: null })
  })
})

describe('seleccionDelScorer — recarga con el scorer abierto', () => {
  it('el elegido en el selector sigue en la ronda: se queda con él y en su hoyo, aunque entre otro jugador', () => {
    const sel = seleccionDelScorer({ ...base, jugadores: [A, B, C], anterior: { seleccionado: 'b', hoyo: 7, fueraDe: null } })
    // Nunca el primero: anotarle a A los golpes de B corrompe otra tarjeta.
    expect(sel).toEqual({ seleccionado: 'b', activo: 'b', hoyo: 7, fueraDe: null })
  })
  it('el golfista volvió a un hoyo anterior a corregir: no lo mueve', () => {
    expect(seleccionDelScorer({ ...base, jugadorParam: 'b', anterior: { seleccionado: 'b', hoyo: 2, fueraDe: null } }).hoyo).toBe(2)
  })
  it('la vuelta ya no tiene ese hoyo (18 → 9): va al primero sin golpes', () => {
    expect(seleccionDelScorer({ ...base, holes: 9, anterior: { seleccionado: 'b', hoyo: 14, fueraDe: null } }).hoyo).toBe(5)
  })
  // Opus PR2 v5 P1: nunca pasarse a otro jugador en silencio, ni con el link ni quedando uno solo.
  const fuera = { seleccionado: null, activo: null, hoyo: null, fueraDe: 'b' }
  it('el elegido salió de la ronda: no anota a nadie y lo dice', () => {
    expect(seleccionDelScorer({ ...base, jugadores: [A, C], anterior: { seleccionado: 'b', hoyo: 7, fueraDe: null } })).toEqual(fuera)
  })
  it('el elegido salió y queda un solo jugador: no se pasa a él', () => {
    expect(seleccionDelScorer({ ...base, jugadores: [A], anterior: { seleccionado: 'b', hoyo: 7, fueraDe: null } })).toEqual(fuera)
  })
  it('el del link `?jugador=` salió: no se pasa al primero', () => {
    expect(seleccionDelScorer({ ...base, jugadores: [A, C], jugadorParam: 'b', anterior: { seleccionado: 'b', hoyo: 7, fueraDe: null } })).toEqual(fuera)
    expect(seleccionDelScorer({ ...base, jugadores: [A, C], jugadorParam: 'b' })).toEqual(fuera)
  })
  it('con el selector a la vista: sigue el selector', () => {
    expect(seleccionDelScorer({ ...base, anterior: { seleccionado: null, hoyo: 1, fueraDe: null } }))
      .toEqual({ seleccionado: null, activo: 'a', hoyo: null, fueraDe: null })
  })
  it('con la pantalla «ya no está» a la vista, otra recarga no lo pasa al jugador de la cuenta ni al único', () => {
    const anterior = { seleccionado: null, hoyo: 1, fueraDe: 'b' }
    expect(seleccionDelScorer({ ...base, jugadores: [A], anterior })).toEqual(fuera)
    expect(seleccionDelScorer({ ...base, jugadores: [{ ...A, user_id: 'ua' }, C], authUserId: 'ua', anterior })).toEqual(fuera)
  })
})
