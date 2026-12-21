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

describe('destino con la tarjeta propia fuera del historial (Fable LB-I P1-1)', () => {
  const copa = { slug: 'lb-open', grupoId: 'g-3', formato: 'match_play' }
  it('Finalizar con el historial pendiente: la ronda terminada, aunque sea copa', async () => {
    const { resultadoAlCerrarLaTarjeta } = await import('./match-en-la-copa')
    expect(resultadoAlCerrarLaTarjeta('ABC', copa, { historialPendiente: true })).toBe('/ronda-libre/ABC?finished=true')
    expect(resultadoAlCerrarLaTarjeta('ABC', copa, { historialPendiente: false })).toBe('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC')
  })
  it('reabrir cerrada con tarjeta por guardar: la ronda; sin ella, la copa', async () => {
    const { rondaCerradaDeLaTarjeta } = await import('./match-en-la-copa')
    expect(rondaCerradaDeLaTarjeta('ABC', copa, { tarjetaPorGuardar: true })).toBe('/ronda-libre/ABC')
    expect(rondaCerradaDeLaTarjeta('ABC', copa)).toBe('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC')
  })
})

describe('«Ver la tarjeta»: el código viaja solo en la URL de quien anotó (Fable LB-I P1-1)', () => {
  it('la ruta lleva el código si se da; la URL solo acepta algo con forma de código', async () => {
    const { rutaDelMatchEnLaCopa, tarjetaPedidaDelMatch } = await import('./match-en-la-copa')
    expect(rutaDelMatchEnLaCopa('lb-open', 'g-1', 'B4F5Y2')).toBe('/torneo/lb-open/en-vivo?match=g-1&tarjeta=B4F5Y2')
    expect(tarjetaPedidaDelMatch('B4F5Y2')).toBe('B4F5Y2')
    for (const malo of [undefined, null, '', ['B4F5Y2'], '../x', 'javascript:x', 'a b', 'AB']) expect(tarjetaPedidaDelMatch(malo as never)).toBeNull()
  })
})

describe('Finalizar la tarjeta de un torneo que no es copa (Padre-Hijo, UX LB P1): el en vivo del torneo', () => {
  const padreHijo = { slug: 'lb-padre-hijo', grupoId: 'g-7', formato: 'scramble' }
  it('va al en vivo del torneo (no al «Resultado final» de su sola pareja)', async () => {
    const { resultadoAlCerrarLaTarjeta, destinoDeLaTarjetaDeTorneo } = await import('./match-en-la-copa')
    expect(resultadoAlCerrarLaTarjeta('ABC', padreHijo)).toBe('/torneo/lb-padre-hijo/en-vivo?tarjeta=ABC')
    expect(destinoDeLaTarjetaDeTorneo(padreHijo, 'ABC')).toBe('/torneo/lb-padre-hijo/en-vivo?tarjeta=ABC')
    expect(destinoDeLaTarjetaDeTorneo(padreHijo)).toBe('/torneo/lb-padre-hijo/en-vivo')
  })
  it('la copa sigue abriendo su match: el mismo destino, con el match', async () => {
    const { destinoDeLaTarjetaDeTorneo } = await import('./match-en-la-copa')
    expect(destinoDeLaTarjetaDeTorneo({ slug: 'lb-open', grupoId: 'g-3', formato: 'match_play' }, 'ABC')).toBe('/torneo/lb-open/en-vivo?match=g-3&tarjeta=ABC')
  })
  it('con el historial pendiente, la ronda terminada (único lugar donde se reintenta)', async () => {
    const { resultadoAlCerrarLaTarjeta } = await import('./match-en-la-copa')
    expect(resultadoAlCerrarLaTarjeta('ABC', padreHijo, { historialPendiente: true })).toBe('/ronda-libre/ABC?finished=true')
  })
  it('ronda libre suelta o torneo desconocido: el resultado de la ronda de siempre', async () => {
    const { resultadoAlCerrarLaTarjeta } = await import('./match-en-la-copa')
    expect(resultadoAlCerrarLaTarjeta('ABC', null)).toBe('/ronda-libre/ABC?finished=true')
    expect(resultadoAlCerrarLaTarjeta('ABC', undefined)).toBe('/ronda-libre/ABC?finished=true')
    expect(resultadoAlCerrarLaTarjeta('ABC', { slug: '' })).toBe('/ronda-libre/ABC?finished=true')
  })
})
