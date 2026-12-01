/**
 * Tarjeta de torneo con un anotador (migración 20261201100000): los predicados del cliente son el espejo de
 * `escritura_de_tarjeta_de_torneo`. Las rondas libres, la Timba y los torneos sin anotador no cambian.
 */
import { describe, it, expect } from 'vitest'
import {
  soloLaAnotaSuAnotador, estadoDelAnotador, abreComoAnotadorAnterior, elScorerDelGrupoDejaAnotar,
} from './permisos'
import { entradaAlScorerDeEquipos, type EquipoConAnotador } from './anotador-de-equipo'

const A = 'user-a'
const B = 'user-b'
const ORGANIZADOR = 'user-org'
const GRUPO = [{ id: 'g1' }]

const tarjeta = (extra: Record<string, unknown> = {}) => ({
  formato_juego: 'stroke_play',
  admin_mode: true,
  admin_user_id: A,
  creador_id: ORGANIZADOR,
  anotador_turno: 0,
  anotadores_previos: [] as string[],
  grupos_de_torneo: GRUPO,
  ronda_libre_jugadores: [{ user_id: A }, { user_id: 'jugador-c' }],
  ...extra,
})

describe('soloLaAnotaSuAnotador', () => {
  it('tarjeta de grupo de torneo con admin_mode', () => {
    expect(soloLaAnotaSuAnotador(tarjeta())).toBe(true)
  })
  it('ronda libre con admin_mode (sin grupo de torneo): no', () => {
    expect(soloLaAnotaSuAnotador(tarjeta({ grupos_de_torneo: [] }))).toBe(false)
    expect(soloLaAnotaSuAnotador(tarjeta({ grupos_de_torneo: undefined }))).toBe(false)
    expect(soloLaAnotaSuAnotador(tarjeta({ grupos_de_torneo: null }))).toBe(false)
  })
  it('torneo sin anotador (admin_mode false): no', () => {
    expect(soloLaAnotaSuAnotador(tarjeta({ admin_mode: false }))).toBe(false)
    expect(soloLaAnotaSuAnotador(null)).toBe(false)
  })
})

describe('elScorerDelGrupoDejaAnotar (panel del organizador)', () => {
  it('tarjeta con anotador, formato individual: solo el anotador', () => {
    expect(elScorerDelGrupoDejaAnotar(tarjeta(), A)).toBe(true)
    expect(elScorerDelGrupoDejaAnotar(tarjeta(), ORGANIZADOR)).toBe(false)
  })
  it('tarjeta con anotador, formato por equipos: el organizador ya no entra (lo rechazaría la compuerta)', () => {
    expect(elScorerDelGrupoDejaAnotar(tarjeta({ formato_juego: 'scramble' }), ORGANIZADOR)).toBe(false)
    expect(elScorerDelGrupoDejaAnotar(tarjeta({ formato_juego: 'scramble' }), A)).toBe(true)
  })
  it('sin anotador y por equipos: como siempre (entra)', () => {
    expect(elScorerDelGrupoDejaAnotar(tarjeta({ formato_juego: 'scramble', admin_mode: false, admin_user_id: null }), ORGANIZADOR)).toBe(true)
  })
  it('ronda libre por equipos con admin_mode: como siempre', () => {
    expect(elScorerDelGrupoDejaAnotar(tarjeta({ formato_juego: 'scramble', grupos_de_torneo: undefined }), ORGANIZADOR)).toBe(true)
  })
  it('sin sesión: no', () => {
    expect(elScorerDelGrupoDejaAnotar(tarjeta(), null)).toBe(false)
  })
})

describe('entradaAlScorerDeEquipos', () => {
  const equipos: EquipoConAnotador[] = [{ id: 'e1' }, { id: 'e2' }]
  const scramble = (extra: Record<string, unknown> = {}) => tarjeta({ formato_juego: 'scramble', ...extra })
  it('tarjeta de torneo con anotador: el anotador anota', () => {
    expect(entradaAlScorerDeEquipos(scramble(), equipos, A)).toBe('anota')
  })
  it('el organizador (creador) y un jugador con cuenta van a la ronda en vivo', () => {
    expect(entradaAlScorerDeEquipos(scramble(), equipos, ORGANIZADOR)).toBe('en_vivo')
    expect(entradaAlScorerDeEquipos(scramble(), equipos, 'jugador-c')).toBe('en_vivo')
  })
  it('la misma ronda sin grupo de torneo: el creador y los jugadores anotan (sin cambio)', () => {
    expect(entradaAlScorerDeEquipos(scramble({ grupos_de_torneo: [] }), equipos, ORGANIZADOR)).toBe('anota')
    expect(entradaAlScorerDeEquipos(scramble({ grupos_de_torneo: [] }), equipos, 'jugador-c')).toBe('anota')
  })
  it('torneo sin anotador: sin cambio', () => {
    expect(entradaAlScorerDeEquipos(scramble({ admin_mode: false, admin_user_id: null }), equipos, ORGANIZADOR)).toBe('anota')
  })
})

describe('estadoDelAnotador', () => {
  it('fuera de una tarjeta con un anotador: siempre anota', () => {
    expect(estadoDelAnotador(tarjeta({ grupos_de_torneo: [] }), B, 7, true)).toBe('anota')
    expect(estadoDelAnotador(tarjeta({ admin_mode: false }), B, null, false)).toBe('anota')
  })
  it('el anotador vigente con la cola al día (o sin cola, o cola sin turno) anota', () => {
    expect(estadoDelAnotador(tarjeta(), A, null, false)).toBe('anota')
    expect(estadoDelAnotador(tarjeta(), A, 0, true)).toBe('anota')
    expect(estadoDelAnotador(tarjeta(), A, null, true)).toBe('anota')
    expect(estadoDelAnotador(tarjeta({ anotador_turno: 2 }), A, 5, false)).toBe('anota')
  })
  it('A→B→A: vuelve a anotar con cola de un turno anterior → entrega primero', () => {
    expect(estadoDelAnotador(tarjeta({ anotador_turno: 2 }), A, 0, true)).toBe('entregando')
  })
  it('desactivado con golpes en la cola → entrega; sin cola → desactivado', () => {
    const cambiada = tarjeta({ admin_user_id: B, anotador_turno: 1, anotadores_previos: [A] })
    expect(estadoDelAnotador(cambiada, A, 0, true)).toBe('entregando')
    expect(estadoDelAnotador(cambiada, A, null, true)).toBe('entregando')
    expect(estadoDelAnotador(cambiada, A, 0, false)).toBe('desactivado')
    expect(estadoDelAnotador(cambiada, A, null, false)).toBe('desactivado')
  })
  it('turno ausente en la ronda (copia vieja) vale 0', () => {
    expect(estadoDelAnotador(tarjeta({ anotador_turno: undefined }), A, 0, true)).toBe('anota')
  })
})

describe('abreComoAnotadorAnterior', () => {
  const cambiada = tarjeta({ admin_user_id: B, anotador_turno: 1, anotadores_previos: [A] })
  it('quien la anotó antes abre el scorer (ve a quién pasó)', () => {
    expect(abreComoAnotadorAnterior(cambiada, A, false)).toBe(true)
  })
  it('con golpes sin entregar también (los entrega primero)', () => {
    expect(abreComoAnotadorAnterior(cambiada, 'jugador-c', true)).toBe(true)
  })
  it('cualquier otro, el anotador vigente, sin sesión o una ronda libre: no', () => {
    expect(abreComoAnotadorAnterior(cambiada, 'jugador-c', false)).toBe(false)
    expect(abreComoAnotadorAnterior(cambiada, B, true)).toBe(false)
    expect(abreComoAnotadorAnterior(cambiada, null, true)).toBe(false)
    expect(abreComoAnotadorAnterior({ ...cambiada, grupos_de_torneo: [] }, A, true)).toBe(false)
  })
})
