import { describe, expect, it } from 'vitest'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { queSePrecarga } from './precarga-de-la-ronda'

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
