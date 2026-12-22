import { describe, it, expect } from 'vitest'
import { CONCEDE, QUITAR_CONCESION } from '@/golf/formats/match-play'
import { darElHoyo as darElHoyoCompleto, estadoDelHoyoDado, ganoElHoyoPorConcesion, golpesQueReemplaza } from './hoyo-dado'
import { hoyosQueNoSeRellenan, jugadoresQueSiguienteRellena } from './hoyos-sin-rellenar'

const J = [{ id: 'a' }, { id: 'b' }]
/** Solo las tarjetas (lo que se pinta); lo que viaja se prueba aparte. */
const darElHoyo = (...a: Parameters<typeof darElHoyoCompleto>) => darElHoyoCompleto(...a).scores

describe('hoyo dado (Regla 3.2b): «Gana el hoyo» en el scorer de grupo', () => {
  it('dar el hoyo a A: B queda con CONCEDE (la misma representación del motor) y A sin golpes', () => {
    const s = darElHoyo(J, { a: { 6: 4 }, b: { 6: 5 } }, 7, 'a')
    expect(s.b[7]).toBe(CONCEDE)
    expect(s.a[7]).toBeUndefined()
    expect(s.a[6]).toBe(4)
    expect(estadoDelHoyoDado(J, s, 7, 'a')).toBe('gano')
    expect(estadoDelHoyoDado(J, s, 7, 'b')).toBe('perdio')
  })
  it('tocar de nuevo al ganador deshace: el hoyo queda vacío para los dos', () => {
    const dado = darElHoyo(J, {}, 7, 'a')
    const deshecho = darElHoyo(J, dado, 7, 'a')
    expect(deshecho.b[7]).toBeUndefined()
    expect(deshecho.a?.[7]).toBeUndefined()
    expect(estadoDelHoyoDado(J, deshecho, 7, 'a')).toBe('libre')
  })
  it('cambiar de ganador: el otro queda con CONCEDE y el primero libre', () => {
    const s = darElHoyo(J, darElHoyo(J, {}, 7, 'a'), 7, 'b')
    expect(s.a[7]).toBe(CONCEDE)
    expect(s.b?.[7]).toBeUndefined()
  })
  it('el ganador con golpes ya anotados: se conservan (el motor no los cuenta en un hoyo dado)', () => {
    const s = darElHoyo(J, { a: { 7: 4 } }, 7, 'a')
    expect(s.a[7]).toBe(4)
    expect(s.b[7]).toBe(CONCEDE)
  })
  it('sin un match de 2 no hay hoyo dado', () => {
    const tres = [...J, { id: 'c' }]
    expect(darElHoyoCompleto(tres, {}, 7, 'a')).toEqual({ scores: {}, envio: {} })
    expect(estadoDelHoyoDado(tres, { b: { 7: CONCEDE } }, 7, 'a')).toBe('libre')
  })
  it('los dos con CONCEDE (dos celulares): empate, nadie «ganó»', () => {
    expect(ganoElHoyoPorConcesion(J, { a: { 7: CONCEDE }, b: { 7: CONCEDE } }, 'a', 7)).toBe(false)
  })
})

describe('el hoyo dado está completo: ni «Siguiente» ni el cierre le inventan golpes al ganador', () => {
  const scores = { a: {}, b: { 7: CONCEDE } }
  it('«Siguiente» no rellena al ganador', () => {
    expect(jugadoresQueSiguienteRellena({ formato: 'match_play', jugadores: J, scores, hoyo: 7, ordenHoyos: [7] })).toEqual([])
  })
  it('el cierre no rellena al ganador', () => {
    expect(hoyosQueNoSeRellenan({ matchResult: null, jugadores: J, jugadorId: 'a', ordenHoyos: [6, 7], scores })).toEqual([7])
  })
})

describe('grupoAlDiaEnHoyo: el hoyo dado cuenta como hecho (✓ y hoyo en que se retoma)', () => {
  it('B dio el 7: el 7 está al día aunque A no tenga golpes', async () => {
    const { grupoAlDiaEnHoyo } = await import('./hoyos-sin-rellenar')
    expect(grupoAlDiaEnHoyo({ jugadores: J, scores: { a: {}, b: { 7: CONCEDE } }, hoyo: 7, ordenHoyos: [7] })).toBe(true)
    expect(grupoAlDiaEnHoyo({ jugadores: J, scores: { a: {}, b: { 7: 5 } }, hoyo: 7, ordenHoyos: [7] })).toBe(false)
  })
})

describe('lo que viaja al servidor (vuelta 3 Fable, P0): deshacer y cambiar de ganador BORRAN el CONCEDE', () => {
  it('dar el hoyo: viaja el CONCEDE del rival y nada del ganador', () => {
    expect(darElHoyoCompleto(J, {}, 7, 'a').envio).toEqual({ b: { 7: CONCEDE } })
  })
  it('deshacer: viaja el borrado (un delta que solo agrega no lo quitaría del servidor)', () => {
    const r = darElHoyoCompleto(J, { b: { 7: CONCEDE } }, 7, 'a')
    expect(r.envio).toEqual({ b: { 7: QUITAR_CONCESION } })
    expect(r.scores.b[7]).toBeUndefined()
  })
  it('cambio de ganador: CONCEDE para el nuevo perdedor y borrado para el anterior', () => {
    const r = darElHoyoCompleto(J, { b: { 7: CONCEDE } }, 7, 'b')
    expect(r.envio).toEqual({ a: { 7: CONCEDE }, b: { 7: QUITAR_CONCESION } })
  })
  it('deshacer con golpes previos: vuelven los golpes (no queda vacío) y viajan como golpes', () => {
    const r = darElHoyoCompleto(J, { b: { 7: CONCEDE } }, 7, 'a', { b: 5 })
    expect(r.scores.b[7]).toBe(5)
    expect(r.envio).toEqual({ b: { 7: 5 } })
  })
  it('la marca nunca queda en las tarjetas que se pintan', () => {
    const r = darElHoyoCompleto(J, { b: { 7: CONCEDE } }, 7, 'b')
    for (const t of Object.values(r.scores)) for (const v of Object.values(t)) expect(typeof v).toBe('number')
  })
})

describe('golpesQueReemplaza (anti-toque de «Gana el hoyo»)', () => {
  it('el rival con golpes: los devuelve (pide 2º toque)', () => {
    expect(golpesQueReemplaza(J, { b: { 7: 5 } }, 7, 'a')).toEqual({ jugadorId: 'b', golpes: 5 })
  })
  it('hoyo vacío, rival con CONCEDE o toque que deshace: null', () => {
    expect(golpesQueReemplaza(J, {}, 7, 'a')).toBeNull()
    expect(golpesQueReemplaza(J, { b: { 7: CONCEDE } }, 7, 'a')).toBeNull()
  })
  it('cambio de ganador con golpes del que ganaba: los devuelve', () => {
    expect(golpesQueReemplaza(J, { a: { 7: 4 }, b: { 7: CONCEDE } }, 7, 'b')).toEqual({ jugadorId: 'a', golpes: 4 })
  })
})

describe('Finalizar con un hoyo dado: la hoja no lo cuenta como «por marcar» (vuelta 3 Fable, punto 7)', () => {
  it('B dio el 7 y el 6 está completo: 0 hoyos por marcar', async () => {
    const { hoyosPorMarcarAlFinalizar } = await import('./tarjeta-historica')
    const { textoConfirmarFinalizar } = await import('@/components/ronda/finalizar-copy')
    const scores = { a: { 6: 4 }, b: { 6: 5, 7: CONCEDE } }
    const tarjetas = J.map(j => ({
      scores: scores[j.id as 'a' | 'b'],
      noRellenar: hoyosQueNoSeRellenan({ matchResult: null, jugadores: J, jugadorId: j.id, ordenHoyos: [6, 7], scores }),
    }))
    const n = hoyosPorMarcarAlFinalizar(tarjetas, [6, 7]).length
    expect(n).toBe(0)
    expect(textoConfirmarFinalizar(n)).toBe(textoConfirmarFinalizar(0))
  })
})
