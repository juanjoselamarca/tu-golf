import { describe, it, expect } from 'vitest'
import { textoDeQuienAnota, TEXTO_NADIE_ANOTA } from './quien-anota'

const ORG = 'u-org'

describe('textoDeQuienAnota', () => {
  it('con anotador fijo: «Anotas tú», su nombre, u «otra persona» si no juega en la salida', () => {
    expect(textoDeQuienAnota({ adminMode: true, anotador: { userId: ORG, nombre: null }, formatoJuego: 'match_play' }, ORG)).toBe('Anotas tú')
    expect(textoDeQuienAnota({ adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' }, formatoJuego: 'match_play' }, ORG)).toBe('Anota Juan')
    expect(textoDeQuienAnota({ adminMode: true, anotador: { userId: 'u-x', nombre: null }, formatoJuego: 'match_play' }, ORG)).toBe('Anota otra persona')
  })

  it('anotador fijo con la cuenta borrada: nadie anota, el organizador tiene que elegir', () => {
    expect(textoDeQuienAnota({ adminMode: true, anotador: null, formatoJuego: 'scramble' }, ORG)).toBe(TEXTO_NADIE_ANOTA)
    expect(TEXTO_NADIE_ANOTA).toBe('Nadie anota: elige anotador')
  })

  it('sin anotador fijo: individual = cada jugador; por equipos no dice nada', () => {
    expect(textoDeQuienAnota({ adminMode: false, anotador: null, formatoJuego: 'stroke_play' }, ORG)).toBe('Anota cada jugador')
    expect(textoDeQuienAnota({ adminMode: false, anotador: null, formatoJuego: 'scramble' }, ORG)).toBeNull()
  })
})
