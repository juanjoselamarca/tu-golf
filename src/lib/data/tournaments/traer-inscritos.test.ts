import { describe, expect, it } from 'vitest'
import { torneoParaTraer, type FilaDeTorneo } from './traer-inscritos'

const inscrito = (x: Partial<NonNullable<FilaDeTorneo['players']>[number]>) => ({
  user_id: null, player_name: 'Ana Prueba', handicap_at_registration: 12.4, status: 'approved', tee_id: 'azul', created_at: '2026-01-01',
  profiles: null, categories: { name: 'Senior' }, ...x,
})
const torneo = (x: Partial<FilaDeTorneo> = {}): FilaDeTorneo => ({
  id: 't1', name: 'Copa', course_id: 'c1', hcp_calc_mode: 'whs', players: [inscrito({})], ...x,
})
const destino = { id: 't2', course_id: 'c1', hcp_calc_mode: 'whs' }

describe('torneoParaTraer', () => {
  it('misma cancha y mismo cálculo: nombre, índice, tee y categoría', () => {
    expect(torneoParaTraer(torneo(), destino, true)).toEqual({
      id: 't1', nombre: 'Copa', delEvento: true,
      jugadores: [{ nombre: 'Ana Prueba', userId: null, hcp: 12.4, teeId: 'azul', pierdeHcp: false, categoria: 'Senior' }],
    })
  })

  it('otra cancha: el índice sirve, el tee no', () => {
    expect(torneoParaTraer(torneo({ course_id: 'c9' }), destino, false).jugadores[0]).toMatchObject({ hcp: 12.4, teeId: null })
  })

  it('un hándicap convertido no pasa por índice, ni sirve en otra cancha', () => {
    expect(torneoParaTraer(torneo({ hcp_calc_mode: 'raw' }), destino, false).jugadores[0]).toMatchObject({ hcp: null, pierdeHcp: true })
    expect(torneoParaTraer(torneo({ hcp_calc_mode: 'raw', course_id: 'c9' }), { ...destino, hcp_calc_mode: 'raw' }, false).jugadores[0].hcp).toBeNull()
    expect(torneoParaTraer(torneo({ hcp_calc_mode: 'raw' }), { ...destino, hcp_calc_mode: 'raw' }, false).jugadores[0].hcp).toBe(12.4)
  })

  it('el que tiene cuenta entra con ella; los retirados y sin nombre no vienen; en orden de inscripción', () => {
    const t = torneo({ players: [
      inscrito({ player_name: 'Último', created_at: '2026-03-01' }),
      inscrito({ user_id: 'u1', player_name: null, profiles: { name: 'Beto Cuenta' }, created_at: '2026-02-01' }),
      inscrito({ status: 'withdrawn' }),
      inscrito({ player_name: ' ' }),
    ] })
    expect(torneoParaTraer(t, destino, false).jugadores.map((j) => [j.nombre, j.userId, j.hcp])).toEqual([['Beto Cuenta', 'u1', null], ['Último', null, 12.4]])
  })
})
