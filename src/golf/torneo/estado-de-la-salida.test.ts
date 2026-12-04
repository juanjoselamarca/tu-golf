import { describe, expect, it } from 'vitest'
import { estadoDeLaSalida, MINUTOS_SIN_ANOTAR, tarjetaTerminada, textoDelEstadoDeLaSalida } from './estado-de-la-salida'

const MIN = 60_000
const AHORA = Date.UTC(2026, 11, 10, 14, 0)
const hace = (min: number) => AHORA - min * MIN
const abierta = (hoyosJugados: number, ultimaMin: number | null) => ({ terminada: false, hoyosJugados, ultimaAnotacionMs: ultimaMin == null ? null : hace(ultimaMin) })

describe('tarjetaTerminada', () => {
  it('cerrada, todos los hoyos o match decidido: terminada', () => {
    expect(tarjetaTerminada({ cerrada: true, hoyosJugados: 3, totalHoyos: 9 })).toBe(true)
    expect(tarjetaTerminada({ cerrada: false, hoyosJugados: 9, totalHoyos: 9 })).toBe(true)
    expect(tarjetaTerminada({ cerrada: false, hoyosJugados: 6, totalHoyos: 9, matchDecidido: true })).toBe(true)
  })
  it('a medio camino: abierta; sin hoyos conocidos (0 de 0) no se da por terminada', () => {
    expect(tarjetaTerminada({ cerrada: false, hoyosJugados: 6, totalHoyos: 9 })).toBe(false)
    expect(tarjetaTerminada({ cerrada: false, hoyosJugados: 0, totalHoyos: 0 })).toBe(false)
  })
})

describe('estadoDeLaSalida', () => {
  it('sin tarjetas: por salir (nunca «Terminada»)', () => {
    expect(estadoDeLaSalida([], null, AHORA)).toEqual({ tipo: 'por_salir' })
  })
  it('todas terminadas: terminada aunque lleve horas sin anotar', () => {
    expect(estadoDeLaSalida([{ terminada: true, hoyosJugados: 6, ultimaAnotacionMs: hace(90) }], null, AHORA)).toEqual({ tipo: 'terminada' })
  })
  it('en curso con un hoyo reciente: «tras N» con la tarjeta que más lleva', () => {
    expect(estadoDeLaSalida([abierta(5, 3), abierta(6, 1)], null, AHORA)).toEqual({ tipo: 'en_curso', tras: 6 })
  })
  it(`justo en ${MINUTOS_SIN_ANOTAR} min sin un hoyo nuevo: sin anotar; un minuto antes, en curso`, () => {
    expect(estadoDeLaSalida([abierta(4, MINUTOS_SIN_ANOTAR)], null, AHORA)).toEqual({ tipo: 'sin_anotar', tras: 4, minutos: MINUTOS_SIN_ANOTAR })
    expect(estadoDeLaSalida([abierta(4, MINUTOS_SIN_ANOTAR - 1)], null, AHORA)).toEqual({ tipo: 'en_curso', tras: 4 })
  })
  it('el reloj es lo último guardado en CUALQUIER tarjeta abierta de la salida', () => {
    expect(estadoDeLaSalida([abierta(4, 40), abierta(4, 2)], null, AHORA).tipo).toBe('en_curso')
  })
  it('una tarjeta terminada (4&3 hace rato) no dispara la alerta de la otra que sigue anotando', () => {
    const s = estadoDeLaSalida([{ terminada: true, hoyosJugados: 6, ultimaAnotacionMs: hace(50) }, abierta(8, 2)], null, AHORA)
    expect(s).toEqual({ tipo: 'en_curso', tras: 8 })
  })
  it('sin hoyos: corre desde la hora de salida (no desde que se armó la tarjeta al iniciar)', () => {
    // Tarjeta armada hace 2 h (inicio del torneo), sale en 10 min: por salir.
    expect(estadoDeLaSalida([abierta(0, 120)], AHORA + 10 * MIN, AHORA)).toEqual({ tipo: 'por_salir' })
    // Salió hace 25 min y nadie anota.
    expect(estadoDeLaSalida([abierta(0, 120)], hace(25), AHORA)).toEqual({ tipo: 'sin_anotar', tras: 0, minutos: 25 })
  })
  it('sin hoyos ni hora de salida: corre desde lo último guardado', () => {
    expect(estadoDeLaSalida([abierta(0, 30)], null, AHORA)).toEqual({ tipo: 'sin_anotar', tras: 0, minutos: 30 })
    expect(estadoDeLaSalida([abierta(0, null)], null, AHORA)).toEqual({ tipo: 'por_salir' })
  })
  it('con hoyos y sin hora de lo último guardado: en curso, sin inventar una alerta', () => {
    expect(estadoDeLaSalida([abierta(3, null)], hace(200), AHORA)).toEqual({ tipo: 'en_curso', tras: 3 })
  })
  it('una hora del futuro (relojes) no da minutos negativos', () => {
    expect(estadoDeLaSalida([{ terminada: false, hoyosJugados: 2, ultimaAnotacionMs: AHORA + 5 * MIN }], null, AHORA)).toEqual({ tipo: 'en_curso', tras: 2 })
  })
})

describe('textoDelEstadoDeLaSalida', () => {
  it('los cuatro estados', () => {
    expect(textoDelEstadoDeLaSalida({ tipo: 'terminada' })).toBe('Terminada')
    expect(textoDelEstadoDeLaSalida({ tipo: 'por_salir' })).toBe('Por salir')
    expect(textoDelEstadoDeLaSalida({ tipo: 'en_curso', tras: 6 })).toBe('tras 6')
    expect(textoDelEstadoDeLaSalida({ tipo: 'sin_anotar', tras: 4, minutos: 25 })).toBe('Sin anotar · 25 min')
  })
  it('más de una hora', () => {
    expect(textoDelEstadoDeLaSalida({ tipo: 'sin_anotar', tras: 4, minutos: 60 })).toBe('Sin anotar · 1 h')
    expect(textoDelEstadoDeLaSalida({ tipo: 'sin_anotar', tras: 4, minutos: 65 })).toBe('Sin anotar · 1 h 5 min')
  })
})
