import { describe, it, expect } from 'vitest'
import { cuentaDeLaTarjeta, hoyosDeLaTarjeta } from './tarjeta-del-jugador'

const neto = { modoJuego: 'neto', vista: 'neto' } as const
const gross = { modoJuego: 'gross', vista: 'gross' } as const

describe('cuentaDeLaTarjeta', () => {
  it('con hándicap: entero y en la vista que se mira', () => {
    expect(cuentaDeLaTarjeta({ hcp: 12.4, holes: 18 }, { formato: 'stroke_play', ...neto })).toEqual({ courseHandicap: 12, modo: 'neto', formato: 'stroke_play' })
    expect(cuentaDeLaTarjeta({ hcp: 12, holes: 18 }, { formato: 'stroke_play', modoJuego: 'neto', vista: 'gross' }).modo).toBe('gross')
  })
  it('un scratch (0) no es «sin hándicap»', () => {
    expect(cuentaDeLaTarjeta({ hcp: 0, holes: 18 }, { formato: 'stableford', ...neto })).toEqual({ courseHandicap: 0, modo: 'neto', formato: 'stableford' })
  })
  it('sin hándicap en un Stableford: neto, por golpes; gross, por puntos', () => {
    const p = { hcp: null, sinIndice: true, holes: 18, claveEmpate: null }
    expect(cuentaDeLaTarjeta(p, { formato: 'stableford', ...neto })).toEqual({ courseHandicap: 0, modo: 'gross', formato: 'stroke_play' })
    expect(cuentaDeLaTarjeta({ ...p, claveEmpate: '1' }, { formato: 'stableford', ...gross }).formato).toBe('stableford')
  })
  it('match play con las filas en bruto: la tarjeta también', () => {
    expect(cuentaDeLaTarjeta({ hcp: 9, holes: 18 }, { formato: 'match_play', ...gross })).toEqual({ courseHandicap: 0, modo: 'gross', formato: 'stroke_play' })
  })
})

it('hoyosDeLaTarjeta: una ronda de 9 no arrastra los 18 del catálogo', () => {
  const catalogo = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1 }))
  expect(hoyosDeLaTarjeta(catalogo, 9).map((h) => h.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  expect(hoyosDeLaTarjeta(catalogo, 18)).toHaveLength(18)
})
