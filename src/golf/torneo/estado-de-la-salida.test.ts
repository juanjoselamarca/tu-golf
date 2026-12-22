import { describe, expect, it } from 'vitest'
import {
  enAlerta, estadoDeLaSalida, estadoDeLaTarjeta, MINUTOS_PARA_PARTIR, MINUTOS_SIN_ANOTAR, sinAlerta, tarjetaTerminada,
  textoDelEstadoDeLaSalida, type EstadoDeLaSalida,
} from './estado-de-la-salida'

const MIN = 60_000
const AHORA = Date.UTC(2026, 11, 10, 14, 0)
const hace = (min: number) => AHORA - min * MIN
const abierta = (hoyosJugados: number, ultimaMin: number | null, salidaMin: number | null = null) => ({
  terminada: false, cerrada: false, hoyosJugados, ultimaAnotacionMs: ultimaMin == null ? null : hace(ultimaMin), salidaMs: salidaMin == null ? null : hace(salidaMin),
})
const deTarjetas = (ts: Array<ReturnType<typeof abierta> | { terminada: true; cerrada: boolean; hoyosJugados: number; ultimaAnotacionMs: number | null; salidaMs: null }>) =>
  estadoDeLaSalida(ts.map((t) => estadoDeLaTarjeta(t, AHORA)))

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

describe('estadoDeLaTarjeta', () => {
  it('terminada y cerrada: terminada aunque lleve horas sin anotar', () => {
    expect(estadoDeLaTarjeta({ terminada: true, cerrada: true, hoyosJugados: 6, ultimaAnotacionMs: hace(90), salidaMs: hace(200) }, AHORA)).toEqual({ tipo: 'terminada' })
  })
  it('jugada entera o match decidido pero sin cerrar: «Falta finalizar» (el punto todavía no cuenta), nunca «Terminada» ni «Sin anotar»', () => {
    const t = { terminada: true, cerrada: false, hoyosJugados: 15, ultimaAnotacionMs: hace(90), salidaMs: hace(200) }
    expect(estadoDeLaTarjeta(t, AHORA)).toEqual({ tipo: 'falta_finalizar' })
    // Con `tarjetaTerminada`: un 4&3 sin cerrar falta finalizarlo; cerrado, terminado.
    const terminada = tarjetaTerminada({ cerrada: false, hoyosJugados: 15, totalHoyos: 18, matchDecidido: true })
    expect(estadoDeLaTarjeta({ ...t, terminada }, AHORA)).toEqual({ tipo: 'falta_finalizar' })
    expect(estadoDeLaTarjeta({ ...t, terminada: true, cerrada: true }, AHORA)).toEqual({ tipo: 'terminada' })
  })
  it(`con hoyos: justo en ${MINUTOS_SIN_ANOTAR} min sin un hoyo nuevo, sin anotar; un minuto antes, en curso`, () => {
    expect(estadoDeLaTarjeta(abierta(4, MINUTOS_SIN_ANOTAR), AHORA)).toEqual({ tipo: 'sin_anotar', tras: 4, minutos: MINUTOS_SIN_ANOTAR })
    expect(estadoDeLaTarjeta(abierta(4, MINUTOS_SIN_ANOTAR - 1), AHORA)).toEqual({ tipo: 'en_curso', tras: 4 })
  })
  it('sin hoyos: nunca «Sin anotar»; «Sin partir» neutro hasta los 35 min de su hora de salida', () => {
    // Tarjeta armada hace 2 h (inicio del torneo): lo último guardado no es su reloj.
    expect(estadoDeLaTarjeta(abierta(0, 120, -10), AHORA)).toEqual({ tipo: 'sin_partir', minutos: null })
    expect(estadoDeLaTarjeta(abierta(0, 120, 25), AHORA)).toEqual({ tipo: 'sin_partir', minutos: null })
    expect(estadoDeLaTarjeta(abierta(0, 120, MINUTOS_PARA_PARTIR - 1), AHORA)).toEqual({ tipo: 'sin_partir', minutos: null })
  })
  it(`sin hoyos y su hora de salida pasó hace ${MINUTOS_PARA_PARTIR} min o más: alerta «Sin partir · N min»`, () => {
    expect(estadoDeLaTarjeta(abierta(0, 120, MINUTOS_PARA_PARTIR), AHORA)).toEqual({ tipo: 'sin_partir', minutos: MINUTOS_PARA_PARTIR })
    expect(estadoDeLaTarjeta(abierta(0, 120, 40), AHORA)).toEqual({ tipo: 'sin_partir', minutos: 40 })
  })
  it('sin hoyos ni hora de salida: «Sin partir» neutro siempre (nunca lo último guardado de la fila como reloj)', () => {
    expect(estadoDeLaTarjeta(abierta(0, 300), AHORA)).toEqual({ tipo: 'sin_partir', minutos: null })
    expect(estadoDeLaTarjeta(abierta(0, null), AHORA)).toEqual({ tipo: 'sin_partir', minutos: null })
  })
  it('ya partió (alguien anotó) aunque el más atrasado lleve 0 hoyos: nunca «Sin partir»; corre el reloj de «Sin anotar»', () => {
    const partida = (ultimaMin: number) => ({ ...abierta(0, ultimaMin, 50), partio: true })
    expect(estadoDeLaTarjeta(partida(5), AHORA)).toEqual({ tipo: 'en_curso', tras: 0 })
    expect(estadoDeLaTarjeta(partida(MINUTOS_SIN_ANOTAR), AHORA)).toEqual({ tipo: 'sin_anotar', tras: 0, minutos: MINUTOS_SIN_ANOTAR })
    // Sin el dato, partió = tiene hoyos (lo de siempre).
    expect(estadoDeLaTarjeta(abierta(0, 5, 50), AHORA)).toEqual({ tipo: 'sin_partir', minutos: 50 })
  })
  it('con hoyos y sin hora de lo último guardado: en curso, sin inventar una alerta', () => {
    expect(estadoDeLaTarjeta(abierta(3, null, 200), AHORA)).toEqual({ tipo: 'en_curso', tras: 3 })
  })
  it('una hora del futuro (relojes) no da minutos negativos', () => {
    expect(estadoDeLaTarjeta({ terminada: false, cerrada: false, hoyosJugados: 2, ultimaAnotacionMs: AHORA + 5 * MIN, salidaMs: null }, AHORA)).toEqual({ tipo: 'en_curso', tras: 2 })
  })
})

describe('estadoDeLaSalida', () => {
  it('sin tarjetas: sin partir (nunca «Terminada»)', () => {
    expect(estadoDeLaSalida([])).toEqual({ tipo: 'sin_partir', minutos: null })
  })
  it('todas terminadas: terminada', () => {
    expect(deTarjetas([{ terminada: true, cerrada: true, hoyosJugados: 6, ultimaAnotacionMs: hace(90), salidaMs: null }])).toEqual({ tipo: 'terminada' })
  })
  it('manda la tarjeta MÁS ATRASADA: un anotador activo no tapa a uno caído en la misma salida', () => {
    expect(deTarjetas([abierta(4, 40), abierta(4, 2)])).toEqual({ tipo: 'sin_anotar', tras: 4, minutos: 40 })
    expect(deTarjetas([abierta(4, 2), abierta(4, 40)])).toEqual({ tipo: 'sin_anotar', tras: 4, minutos: 40 })
  })
  it('dos en alerta: la que lleva más minutos', () => {
    expect(deTarjetas([abierta(4, 25), abierta(0, null, 50)])).toEqual({ tipo: 'sin_partir', minutos: 50 })
  })
  it('en curso sin alertas: «tras N» con la que menos hoyos lleva', () => {
    expect(deTarjetas([abierta(6, 1), abierta(5, 3)])).toEqual({ tipo: 'en_curso', tras: 5 })
  })
  it('una tarjeta terminada (4&3 hace rato) no dispara la alerta de la otra que sigue anotando', () => {
    expect(deTarjetas([{ terminada: true, cerrada: true, hoyosJugados: 6, ultimaAnotacionMs: hace(50), salidaMs: null }, abierta(8, 2)])).toEqual({ tipo: 'en_curso', tras: 8 })
  })
  it('una sin finalizar: «Falta finalizar» sobre «tras N» y «Terminada»; una alerta con reloj manda sobre ella', () => {
    const sinCerrar = { terminada: true as const, cerrada: false, hoyosJugados: 15, ultimaAnotacionMs: hace(30), salidaMs: null }
    const cerrada = { ...sinCerrar, cerrada: true }
    expect(deTarjetas([cerrada, sinCerrar])).toEqual({ tipo: 'falta_finalizar' })
    expect(deTarjetas([sinCerrar, abierta(8, 2)])).toEqual({ tipo: 'falta_finalizar' })
    expect(deTarjetas([sinCerrar, abierta(8, 40)])).toEqual({ tipo: 'sin_anotar', tras: 8, minutos: 40 })
  })
  it('una en curso y otra sin partir dentro del margen: «tras N» (sin alerta)', () => {
    expect(deTarjetas([abierta(2, 1, 15), abierta(0, null, 15)])).toEqual({ tipo: 'en_curso', tras: 2 })
  })
})

describe('enAlerta y sinAlerta', () => {
  const casos: Array<[EstadoDeLaSalida, boolean, EstadoDeLaSalida]> = [
    [{ tipo: 'sin_anotar', tras: 4, minutos: 25 }, true, { tipo: 'en_curso', tras: 4 }],
    [{ tipo: 'sin_partir', minutos: 40 }, true, { tipo: 'sin_partir', minutos: null }],
    [{ tipo: 'sin_partir', minutos: null }, false, { tipo: 'sin_partir', minutos: null }],
    [{ tipo: 'en_curso', tras: 3 }, false, { tipo: 'en_curso', tras: 3 }],
    [{ tipo: 'terminada' }, false, { tipo: 'terminada' }],
    [{ tipo: 'falta_finalizar' }, false, { tipo: 'falta_finalizar' }],
  ]
  it.each(casos)('%j', (e, alerta, neutro) => {
    expect(enAlerta(e)).toBe(alerta)
    expect(sinAlerta(e)).toEqual(neutro)
  })
})

describe('textoDelEstadoDeLaSalida', () => {
  it('los estados', () => {
    expect(textoDelEstadoDeLaSalida({ tipo: 'terminada' })).toBe('Terminada')
    expect(textoDelEstadoDeLaSalida({ tipo: 'falta_finalizar' })).toBe('Falta finalizar')
    expect(textoDelEstadoDeLaSalida({ tipo: 'sin_partir', minutos: null })).toBe('Sin partir')
    expect(textoDelEstadoDeLaSalida({ tipo: 'sin_partir', minutos: 40 })).toBe('Sin partir · 40 min')
    expect(textoDelEstadoDeLaSalida({ tipo: 'en_curso', tras: 6 })).toBe('tras 6')
    expect(textoDelEstadoDeLaSalida({ tipo: 'sin_anotar', tras: 4, minutos: 25 })).toBe('Sin anotar · 25 min')
  })
  it('más de una hora', () => {
    expect(textoDelEstadoDeLaSalida({ tipo: 'sin_anotar', tras: 4, minutos: 60 })).toBe('Sin anotar · 1 h')
    expect(textoDelEstadoDeLaSalida({ tipo: 'sin_anotar', tras: 4, minutos: 65 })).toBe('Sin anotar · 1 h 5 min')
  })
})
