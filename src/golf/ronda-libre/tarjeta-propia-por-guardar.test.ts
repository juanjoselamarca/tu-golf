import { describe, it, expect } from 'vitest'
import { CONCEDE } from '@/golf/formats/match-play'
import { equiposConGolpesEnPantalla, rondaConGolpesEnPantalla, tarjetaPropiaParaElHistorial } from './tarjeta-propia-por-guardar'

const ronda = (formato: string, mios: Record<string, number>, rival: Record<string, number> = { 1: 4 }) => ({
  formato_juego: formato, ronda_libre_jugadores: [{ id: 'j1', user_id: 'u1', scores: mios }, { id: 'j2', user_id: 'u2', scores: rival }],
})

describe('tarjetaPropiaParaElHistorial: fuente única de «se ofrece guardar» (Fable LB-I v2 P2-2)', () => {
  it('tarjeta propia con golpes: su id; sin golpes, sin sesión, ajena o skins: null', () => {
    expect(tarjetaPropiaParaElHistorial(ronda('match_play', { 1: 5 }), 'u1', [])).toBe('j1')
    expect(tarjetaPropiaParaElHistorial(ronda('match_play', {}), 'u1', [])).toBeNull()
    expect(tarjetaPropiaParaElHistorial(ronda('match_play', { 1: 5 }), null, [])).toBeNull()
    expect(tarjetaPropiaParaElHistorial(ronda('match_play', { 1: 5 }), 'otro', [])).toBeNull()
    expect(tarjetaPropiaParaElHistorial(ronda('skins', { 1: 5 }), 'u1', [])).toBeNull()
  })
  it('va solo por estructura (equipo de club): null', () => {
    expect(tarjetaPropiaParaElHistorial(ronda('stroke_play', { 1: 5 }), 'u1', [{ jugadorIds: ['j1'], handicap_origen: 'club' }])).toBeNull()
  })
  it('bola compartida: cuentan los golpes del equipo, no los de la fila del jugador', () => {
    expect(tarjetaPropiaParaElHistorial(ronda('scramble', {}), 'u1', [{ jugadorIds: ['j1', 'j2'], scores: { 1: 4 } }])).toBe('j1')
    expect(tarjetaPropiaParaElHistorial(ronda('scramble', { 1: 5 }), 'u1', [{ jugadorIds: ['j1', 'j2'], scores: {} }])).toBeNull()
  })
  it('match play sin golpes propios pero con hoyos dados: se ofrece (el guardado los estima) (Fable LB-I v3 a)', () => {
    // Perdí el 1 concediéndolo y gané el 2 sin terminar (el rival lo concedió): la tarjeta tiene 2 hoyos estimados.
    expect(tarjetaPropiaParaElHistorial(ronda('match_play', { 1: CONCEDE }, { 2: CONCEDE }), 'u1', [])).toBe('j1')
    expect(tarjetaPropiaParaElHistorial(ronda('match_play', {}, { 2: CONCEDE }), 'u1', [])).toBe('j1')
    // Fuera del match play un -1 no es un hoyo dado.
    expect(tarjetaPropiaParaElHistorial(ronda('stroke_play', { 1: CONCEDE }, {}), 'u1', [])).toBeNull()
  })
})

describe('golpes en pantalla ENCIMA de los guardados, hoyo por hoyo (Fable LB-I v2 P2-1, v3 P2-1)', () => {
  it('rondaConGolpesEnPantalla: lo en pantalla gana en su hoyo; lo demás queda; sin pantalla, la misma tarjeta', () => {
    const r = { id: 'r', ronda_libre_jugadores: [{ id: 'j1', scores: { 1: 5, 3: 7 } }, { id: 'j2', scores: null }] }
    const out = rondaConGolpesEnPantalla(r, { j1: { 1: 4, 2: 6 } })
    expect(out.ronda_libre_jugadores[0].scores).toEqual({ 1: 4, 2: 6, 3: 7 })
    expect(out.ronda_libre_jugadores[1]).toBe(r.ronda_libre_jugadores[1])
    expect(rondaConGolpesEnPantalla({ id: 'r', ronda_libre_jugadores: [{ id: 'j1', scores: null }] }, { j1: { 3: 4 } }).ronda_libre_jugadores[0].scores).toEqual({ 3: 4 })
  })
  it('equiposConGolpesEnPantalla: un {} en pantalla no esconde los golpes guardados del equipo', () => {
    const leidos = [{ id: 'e1', jugadorIds: ['j1', 'j2'], scores: { 1: 4 } }]
    const out = equiposConGolpesEnPantalla(leidos, [{ id: 'e1', jugadorIds: ['j1', 'j2'], scores: {} }])
    expect(out[0].scores).toEqual({ 1: 4 })
    expect(tarjetaPropiaParaElHistorial(ronda('scramble', {}), 'u1', out)).toBe('j1')
  })
  it('equiposConGolpesEnPantalla: lo en pantalla gana en su hoyo; un equipo que no está en pantalla queda igual', () => {
    const leidos = [{ id: 'e1', jugadorIds: ['j1'], scores: { 1: 4, 2: 5 } }, { id: 'e2', jugadorIds: ['j2'], scores: { 1: 6 } }]
    const out = equiposConGolpesEnPantalla(leidos, [{ id: 'e1', jugadorIds: ['j1'], scores: { 2: 3, 3: 4 } }])
    expect(out[0].scores).toEqual({ 1: 4, 2: 3, 3: 4 })
    expect(out[1]).toBe(leidos[1])
  })
})
