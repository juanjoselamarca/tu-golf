// materializarGrupoDelTorneo y su contexto: la misma tarjeta para el inicio y para la llave (plan de llaves §5).
// El cableado del inicio lo fija `start/route.test.ts` (mockea `materializeGroupScorecard` y ve sus argumentos).

import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockRonda = vi.fn()
vi.mock('./rounds', () => ({ fetchRoundPlayConfig: (...a: unknown[]) => mockRonda(...a) }))
const mockTees = vi.fn()
vi.mock('./tabla-si-del-match', () => ({ contextoTeesDelTorneo: (...a: unknown[]) => mockTees(...a) }))
const mockMaterialize = vi.fn()
const mockHcpEquipos = vi.fn()
vi.mock('./startTournament', () => ({
  materializeGroupScorecard: (...a: unknown[]) => mockMaterialize(...a),
  fetchContextoHcpDeEquipos: (...a: unknown[]) => mockHcpEquipos(...a),
}))

import { ErrorTeesDelTorneo, leerContextoDeMaterializar, materializarGrupoDelTorneo, type TorneoParaMaterializar } from './materializar-grupo'
import type { SupabaseClient } from '@supabase/supabase-js'

const svc = {} as SupabaseClient
const torneo = {
  id: 't1', organizer_id: 'org', course_id: 'c1', hole_count: 18, date_start: '2026-12-01', total_rounds: 1,
  format: 'match_play', formato_juego: 'match_play', modo_juego: 'neto', hcp_pct: 100, tees: 'Azul',
  course_name: null, courses: null, hoyo_inicio: 1,
} as TorneoParaMaterializar

beforeEach(() => {
  mockRonda.mockReset().mockImplementation(async (_s: unknown, t: { date_start: string | null }) => ({ courseId: 'c1', holeCount: 18, date: t.date_start }))
  mockTees.mockReset().mockResolvedValue({ tees: 'contexto' })
  mockHcpEquipos.mockReset().mockResolvedValue(null)
  mockMaterialize.mockReset().mockResolvedValue({ ok: true, groupId: 'g', rondaId: 'r', jugadorRondaIds: [] })
})

describe('leerContextoDeMaterializar', () => {
  it('la tarjeta lleva la fecha que se le pide, no la del torneo (un cruce de la llave se juega otro día)', async () => {
    const c = await leerContextoDeMaterializar(svc, torneo, '2026-12-20')
    expect(c.ronda1.date).toBe('2026-12-20')
    expect(mockTees).toHaveBeenCalledWith(svc, 'c1', 'Azul')
    expect(c.teesDelTorneo).toEqual({ tees: 'contexto' })
  })

  it('si fallan los tees lanza ErrorTeesDelTorneo con la causa; otro error sale tal cual', async () => {
    const causa = new Error('timeout')
    mockTees.mockRejectedValue(causa)
    const err = await leerContextoDeMaterializar(svc, torneo, null).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ErrorTeesDelTorneo)
    expect((err as ErrorTeesDelTorneo).causa).toBe(causa)

    mockTees.mockResolvedValue({})
    const otro = new Error('ratings')
    mockHcpEquipos.mockRejectedValue(otro)
    await expect(leerContextoDeMaterializar(svc, torneo, null)).rejects.toBe(otro)
  })
})

describe('materializarGrupoDelTorneo', () => {
  it('arma la tarjeta a nombre del organizador con el contexto completo', async () => {
    const contexto = { ronda1: { courseId: 'c1', holeCount: 18, date: '2026-12-20' }, hcpEquipos: null, teesDelTorneo: { x: 1 } as never }
    const grupo = { id: 'g1', name: 'Cuartos 1', ronda_libre_id: null, players: [] }
    await materializarGrupoDelTorneo(svc, { torneo, grupo, inscritos: [], contexto })
    expect(mockMaterialize).toHaveBeenCalledWith(svc, {
      tournament: torneo, group: grupo, players: [], ronda1: contexto.ronda1, creatorId: 'org',
      hcpEquipos: null, teesDelTorneo: contexto.teesDelTorneo,
    })
  })
})
