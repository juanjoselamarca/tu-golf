import { describe, it, expect } from 'vitest'
import { destinoDeLaTarjetaEnLaCopa, matchPedidoEnLaCopa, rutaDelMatchEnLaCopa } from './match-en-la-copa'

describe('match en la copa (LB-I)', () => {
  it('rutaDelMatchEnLaCopa: el en vivo del torneo con ?match=<grupo>', () => {
    expect(rutaDelMatchEnLaCopa('lb-open', 'g-1')).toBe('/torneo/lb-open/en-vivo?match=g-1')
    expect(rutaDelMatchEnLaCopa('lb-open', 'a b&c')).toBe('/torneo/lb-open/en-vivo?match=a%20b%26c')
  })

  it('destinoDeLaTarjetaEnLaCopa: solo un torneo match play con el grupo conocido va a la copa', () => {
    const copa = { slug: 'lb-open', grupoId: 'g-1', formato: 'match_play' }
    expect(destinoDeLaTarjetaEnLaCopa(copa)).toBe('/torneo/lb-open/en-vivo?match=g-1')
    // Otros formatos: nada cambia.
    for (const formato of ['stroke_play', 'stableford', 'scramble', 'best_ball', 'foursome']) {
      expect(destinoDeLaTarjetaEnLaCopa({ ...copa, formato })).toBeNull()
    }
    // Ronda libre suelta, no se sabe (lectura fallida) o copia local sin grupo/formato: nunca se adivina una copa.
    expect(destinoDeLaTarjetaEnLaCopa(null)).toBeNull()
    expect(destinoDeLaTarjetaEnLaCopa(undefined)).toBeNull()
    expect(destinoDeLaTarjetaEnLaCopa({ slug: 'lb-open', formato: 'match_play' })).toBeNull()
    expect(destinoDeLaTarjetaEnLaCopa({ slug: 'lb-open', grupoId: 'g-1' })).toBeNull()
  })

  it('matchPedidoEnLaCopa: solo un id que está en la copa; lo demás se ignora sin error', () => {
    const matches = [{ id: 'g-1' }, { id: 'g-2' }]
    expect(matchPedidoEnLaCopa('g-2', matches)).toBe('g-2')
    expect(matchPedidoEnLaCopa('g-9', matches)).toBeNull()
    expect(matchPedidoEnLaCopa('', matches)).toBeNull()
    expect(matchPedidoEnLaCopa(null, matches)).toBeNull()
    expect(matchPedidoEnLaCopa(undefined, matches)).toBeNull()
    expect(matchPedidoEnLaCopa(['g-1', 'g-2'], matches)).toBeNull()
    expect(matchPedidoEnLaCopa('g-1', [])).toBeNull()
  })
})
