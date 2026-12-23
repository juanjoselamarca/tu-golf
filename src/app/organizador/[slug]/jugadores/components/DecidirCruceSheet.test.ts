// @vitest-environment jsdom
// La línea bajo el título de «Decidir el match»: por qué lo decide el comité, sin traducir la jerga.
import { describe, expect, it } from 'vitest'
import { motivoDeLaDecision } from './DecidirCruceSheet'

describe('motivoDeLaDecision', () => {
  it('una línea por decisión: AS, walkover, retiro y el match que no terminó', () => {
    expect(motivoDeLaDecision('desempate')).toBe('Terminó AS. Elige quién pasa.')
    expect(motivoDeLaDecision('walkover')).toBe('Elige quién pasa por walkover.')
    expect(motivoDeLaDecision('retiro')).toBe('Elige quién pasa por retiro.')
    // Nadie se retiró: no dice «por retiro» ni «por comite».
    expect(motivoDeLaDecision('comite')).toBe('El match no terminó. Elige quién pasa.')
  })
})
