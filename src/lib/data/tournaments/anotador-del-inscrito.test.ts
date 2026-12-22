import { describe, expect, it } from 'vitest'
import { anotaTodasLasTarjetas, type FilaDelInscritoEnGrupo } from './anotador-del-inscrito'

const fila = (player_id: string, jugador_ronda_id: string | null, g: Partial<{ tournament_id: string; anotador_user_id: string | null; admin_mode: boolean; admin_user_id: string | null; estado: string }> = {}): FilaDelInscritoEnGrupo => ({
  player_id, jugador_ronda_id,
  tournament_groups: {
    tournament_id: g.tournament_id ?? 'T1', anotador_user_id: g.anotador_user_id ?? null,
    rondas_libres: { admin_mode: g.admin_mode ?? false, admin_user_id: g.admin_user_id ?? null, estado: g.estado ?? 'en_curso' },
  },
})
const base = { tournamentId: 'T1', userId: 'U', equipos: [] }

describe('anotaTodasLasTarjetas (retiro desde el scorer de torneo)', () => {
  it('el anotador único de la ronda (modo admin) sí', () => {
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [fila('p1', 'j1', { admin_mode: true, admin_user_id: 'U' })] })).toBe(true)
  })
  it('admin_user_id sin modo admin no basta (misma regla que anotaLaRonda)', () => {
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [fila('p1', 'j1', { admin_mode: false, admin_user_id: 'U' })] })).toBe(false)
  })
  it('el anotador designado del grupo sí', () => {
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [fila('p1', 'j1', { anotador_user_id: 'U' })] })).toBe(true)
  })
  it('quien anota el equipo del inscrito sí; el de otro equipo no', () => {
    const filas = [fila('p1', 'j1')]
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas, equipos: [{ jugador_id: 'j1', ronda_equipos: { anotador_user_id: 'U' } }] })).toBe(true)
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas, equipos: [{ jugador_id: 'j2', ronda_equipos: { anotador_user_id: 'U' } }] })).toBe(false)
  })
  it('la pareja: tiene que anotar las dos tarjetas', () => {
    const filas = [fila('p1', 'j1', { anotador_user_id: 'U' }), fila('p2', 'j2', { anotador_user_id: 'OTRO' })]
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1', 'p2'], filas })).toBe(false)
  })
  it('sin fila de grupo, sin tarjeta, de otro torneo o sin inscritos: no', () => {
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [] })).toBe(false)
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [fila('p1', null, { anotador_user_id: 'U' })] })).toBe(false)
    expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [fila('p1', 'j1', { tournament_id: 'T2', anotador_user_id: 'U' })] })).toBe(false)
    expect(anotaTodasLasTarjetas({ ...base, playerIds: [], filas: [] })).toBe(false)
  })
  it('la ronda de la tarjeta ya no está en curso: nadie la anota (ni el designado, ni el modo admin, ni el del equipo)', () => {
    for (const estado of ['finalizada', 'cancelada']) {
      expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [fila('p1', 'j1', { anotador_user_id: 'U', estado })] })).toBe(false)
      expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [fila('p1', 'j1', { admin_mode: true, admin_user_id: 'U', estado })] })).toBe(false)
      expect(anotaTodasLasTarjetas({ ...base, playerIds: ['p1'], filas: [fila('p1', 'j1', { estado })], equipos: [{ jugador_id: 'j1', ronda_equipos: { anotador_user_id: 'U' } }] })).toBe(false)
    }
  })
})
