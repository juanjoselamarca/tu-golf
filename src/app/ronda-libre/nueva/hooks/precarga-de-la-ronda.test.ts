import { describe, expect, it } from 'vitest'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { entradaConLaPrecarga, queSePrecarga } from './precarga-de-la-ronda'

describe('entradaConLaPrecarga — quién se salta el paso 1', () => {
  const con = (over: Partial<RondaReciente>) => ({ ronda: { ...ronda('leones'), ...over } })
  it('quien repite su última ronda entera abre en el paso 2', () => {
    expect(entradaConLaPrecarga(con({}))).toBe('paso2')
    expect(entradaConLaPrecarga(con({ formato_juego: 'scramble' }))).toBe('paso2')
  })
  it.each([
    ['solo la cancha', { cancha: { id: 'leones', nombre: 'C.G. Los Leones' } }],
    ['nada', null],
    ['una ronda sin nombre de cancha', con({ course_name: '' })],
    ['una Timba: no se repite sola', con({ formato_juego: 'personalizado' })],
    ['un Skins: no se repite solo', con({ formato_juego: 'skins' })],
  ])('en el 1 con %s', (_, precarga) => {
    expect(entradaConLaPrecarga(precarga)).toBe('paso1')
  })
})

const ronda = (course_id: string | null): RondaReciente => ({
  course_name: 'Los Leones', cancha: { club: 'C.G. Los Leones', recorrido: null }, course_id, tees: 'Azul', holes: 18,
  hoyo_inicio: 1, formato_juego: 'match_play', modo_juego: 'neto', fecha: '2026-12-20', jugadores: [],
} as unknown as RondaReciente)
const LEONES = { id: 'leones', nombre: 'C.G. Los Leones' }
const PRINCE = { id: 'prince', nombre: 'Prince of Wales C.C.' }

describe('queSePrecarga', () => {
  it('la última ronda entera cuando la cancha recordada es la misma (el caso de casi todos)', () => {
    expect(queSePrecarga(ronda('leones'), LEONES)).toEqual({ ronda: ronda('leones') })
  })

  it('también cuando la ronda se repite con otra ficha de la misma cancha: el navegador recuerda la guardada', () => {
    const repetida = { ...ronda('varones'), course_id_guardado: 'damas' }
    expect(queSePrecarga(repetida, { id: 'damas', nombre: 'C.G. El Alba' })).toEqual({ ronda: repetida })
    expect(queSePrecarga(repetida, PRINCE)).toEqual({ cancha: PRINCE })
  })

  it('la última ronda entera cuando el navegador no recuerda cancha (teléfono nuevo)', () => {
    expect(queSePrecarga(ronda('leones'), null)).toEqual({ ronda: ronda('leones') })
  })

  it('solo la cancha recordada cuando es otra: la eligió después de su última ronda terminada', () => {
    expect(queSePrecarga(ronda('leones'), PRINCE)).toEqual({ cancha: PRINCE })
  })

  it('solo la cancha cuando no hay rondas, o la última no tiene cancha del catálogo', () => {
    expect(queSePrecarga(null, LEONES)).toEqual({ cancha: LEONES })
    expect(queSePrecarga(ronda(null), LEONES)).toEqual({ cancha: LEONES })
  })

  it('nada cuando no hay de dónde sacar: primera vez', () => {
    expect(queSePrecarga(null, null)).toBeNull()
    expect(queSePrecarga(ronda(null), null)).toBeNull()
  })
})
