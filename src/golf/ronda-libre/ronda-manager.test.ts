/**
 * `isRondaManager`, mirror of `is_ronda_manager` (migration 20261207230000): the creator, or a tournament admin with
 * 'play.run' the base confirmed (`manager_user_ids`), manages a group card like its creator.
 */
import { describe, it, expect } from 'vitest'
import { isRondaManager, puedeDescartarRonda } from './permisos'
import { anotaSinSerJugador, entradaAlScorerDeEquipos, equiposPorTerminar, puedeEscribirHandicapDeClub, type EquipoConAnotador } from './anotador-de-equipo'

const OWNER = 'user-owner'
const ADMIN = 'user-admin'
const OUTSIDER = 'user-outsider'
const PLAYER = 'user-player'

const tournamentCard = (extra: Record<string, unknown> = {}) => ({
  id: 'r1',
  formato_juego: 'scramble',
  admin_mode: false,
  admin_user_id: null,
  creador_id: OWNER,
  grupos_de_torneo: [{ id: 'g1' }],
  ronda_libre_jugadores: [{ user_id: PLAYER }],
  ...extra,
})
const confirmed = (extra: Record<string, unknown> = {}) => tournamentCard({ manager_user_ids: [ADMIN], ...extra })
const freeRound = (extra: Record<string, unknown> = {}) => tournamentCard({ grupos_de_torneo: [], ...extra })
const equipos: EquipoConAnotador[] = [
  { id: 'e1', handicap_origen: 'comite', anotador_user_id: null },
  { id: 'e2', handicap_origen: 'comite', anotador_user_id: null },
]

describe('isRondaManager', () => {
  it('the creator manages the round', () => {
    expect(isRondaManager(tournamentCard(), OWNER)).toBe(true)
  })
  it('a tournament admin manages it once the base confirmed it', () => {
    expect(isRondaManager(confirmed(), ADMIN)).toBe(true)
    expect(isRondaManager(tournamentCard(), ADMIN)).toBe(false)
  })
  it('an outsider, no session or no round: no', () => {
    expect(isRondaManager(confirmed(), OUTSIDER)).toBe(false)
    expect(isRondaManager(confirmed(), null)).toBe(false)
    expect(isRondaManager(null, OWNER)).toBe(false)
  })
})

describe('entradaAlScorerDeEquipos on a tournament card without a scorer', () => {
  it('creator, confirmed admin and player score; an unconfirmed admin or an outsider goes to the live view', () => {
    expect(entradaAlScorerDeEquipos(tournamentCard(), equipos, OWNER)).toBe('anota')
    expect(entradaAlScorerDeEquipos(confirmed(), equipos, ADMIN)).toBe('anota')
    expect(entradaAlScorerDeEquipos(confirmed(), equipos, PLAYER)).toBe('anota')
    expect(entradaAlScorerDeEquipos(tournamentCard(), equipos, ADMIN)).toBe('en_vivo')
    expect(entradaAlScorerDeEquipos(confirmed(), equipos, OUTSIDER)).toBe('en_vivo')
  })
  it('the confirmed admin scores every team, like the creator', () => {
    expect(equiposPorTerminar(confirmed(), equipos, ADMIN).map(e => e.id)).toEqual(['e1', 'e2'])
    expect(anotaSinSerJugador(confirmed(), ADMIN)).toBe(true)
  })
  it('a card with its own scorer stays his alone', () => {
    const conAnotador = confirmed({ admin_mode: true, admin_user_id: PLAYER })
    expect(entradaAlScorerDeEquipos(conAnotador, equipos, ADMIN)).toBe('en_vivo')
    expect(entradaAlScorerDeEquipos(conAnotador, equipos, PLAYER)).toBe('anota')
  })
})

describe('free round without a tournament', () => {
  it('only the creator manages it (no confirmation exists for it)', () => {
    expect(entradaAlScorerDeEquipos(freeRound(), equipos, OWNER)).toBe('anota')
    expect(entradaAlScorerDeEquipos(freeRound(), equipos, ADMIN)).toBe('en_vivo')
    expect(entradaAlScorerDeEquipos(freeRound(), equipos, OUTSIDER)).toBe('en_vivo')
  })
})

describe('rules the base kept for the creator alone', () => {
  it('discarding the round and writing a club handicap ignore the confirmation', () => {
    expect(puedeDescartarRonda(confirmed(), ADMIN, 'suelta')).toBe(false)
    expect(puedeEscribirHandicapDeClub(confirmed(), { anotador_user_id: null }, ADMIN)).toBe(false)
  })
})
