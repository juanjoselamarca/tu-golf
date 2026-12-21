import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  listPlayers, setPlayerTeeId,
  withdrawPlayer, disqualifyPlayer, destinoDelScorer, inscritoSinGrupo, fetchScorerDeTarjetaDeGrupo, deletePlayer,
} from './players'
import { ErrorJugadorEnLaLlave, MENSAJE_JUGADOR_EN_LA_LLAVE } from './llave-errores'

const mockFrom = vi.fn()
const mockSupabase = { from: mockFrom } as unknown as Parameters<typeof listPlayers>[0]

beforeEach(() => { mockFrom.mockReset() })

describe('listPlayers', () => {
  it('selecciona players con profiles, categories y tee_id, filtra por tournament_id', async () => {
    const select = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: [{ id: 'p1', tee_id: null }], error: null })
    mockFrom.mockReturnValue({ select, eq })
    const out = await listPlayers(mockSupabase, 'torneo-1')
    expect(mockFrom).toHaveBeenCalledWith('players')
    expect(select).toHaveBeenCalledWith(expect.stringContaining('tee_id'))
    expect(eq).toHaveBeenCalledWith('tournament_id', 'torneo-1')
    expect(out).toEqual([{ id: 'p1', tee_id: null }])
  })

  it('propaga error de Supabase', async () => {
    const select = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: { message: 'rls denied' } })
    mockFrom.mockReturnValue({ select, eq })
    await expect(listPlayers(mockSupabase, 't1')).rejects.toThrow('rls denied')
  })
})

describe('setPlayerTeeId', () => {
  it('llama update con tee_id string', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: null })
    mockFrom.mockReturnValue({ update, eq })
    await setPlayerTeeId(mockSupabase, 'p1', 't-azul')
    expect(update).toHaveBeenCalledWith({ tee_id: 't-azul' })
    expect(eq).toHaveBeenCalledWith('id', 'p1')
  })

  it('acepta null para limpiar la asignación', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: null })
    mockFrom.mockReturnValue({ update, eq })
    await setPlayerTeeId(mockSupabase, 'p1', null)
    expect(update).toHaveBeenCalledWith({ tee_id: null })
  })

  it('propaga error de Supabase', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: { message: 'boom' } })
    mockFrom.mockReturnValue({ update, eq })
    await expect(setPlayerTeeId(mockSupabase, 'p1', 't-azul')).rejects.toThrow('boom')
  })
})

describe('withdrawPlayer', () => {
  it('marca status="withdrawn"', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: null })
    mockFrom.mockReturnValue({ update, eq })
    await withdrawPlayer(mockSupabase, 'p1')
    expect(update).toHaveBeenCalledWith({ status: 'withdrawn' })
  })
})

describe('disqualifyPlayer', () => {
  it('marca status="disqualified"', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: null })
    mockFrom.mockReturnValue({ update, eq })
    await disqualifyPlayer(mockSupabase, 'p1')
    expect(update).toHaveBeenCalledWith({ status: 'disqualified' })
  })
})

describe('deletePlayer', () => {
  const conError = (error: unknown) => {
    const eq = vi.fn().mockResolvedValue({ error })
    mockFrom.mockReturnValue({ delete: () => ({ eq }) })
    return eq
  }
  it('borra por id', async () => {
    const eq = conError(null)
    await deletePlayer(mockSupabase, 'p1')
    expect(mockFrom).toHaveBeenCalledWith('players')
    expect(eq).toHaveBeenCalledWith('id', 'p1')
  })
  it('en la llave (23503 de los cruces): ErrorJugadorEnLaLlave con el texto para el organizador', async () => {
    conError({ code: '23503', message: 'update or delete on table "players" violates foreign key constraint "tournament_bracket_matches_player_b_id_fkey" on table "tournament_bracket_matches"' })
    const err = await deletePlayer(mockSupabase, 'p1').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ErrorJugadorEnLaLlave)
    expect((err as Error).message).toBe(MENSAJE_JUGADOR_EN_LA_LLAVE)
  })
  it('otro 23503 u otro error: lo propaga tal cual', async () => {
    conError({ code: '23503', message: 'violates foreign key constraint on table "scores"' })
    const err = await deletePlayer(mockSupabase, 'p1').catch((e: unknown) => e)
    expect(err).not.toBeInstanceOf(ErrorJugadorEnLaLlave)
    expect((err as Error).message).toMatch(/scores/)
  })
})

describe('destinoDelScorer — el jugador anota donde lee el leaderboard', () => {
  it('torneo sin rondas de grupo → scorer del torneo (legacy)', () => {
    expect(destinoDelScorer('p1', [])).toEqual({ tipo: 'torneo' })
    expect(destinoDelScorer('p1', [{ ronda_libre_id: null, tournament_group_players: [{ player_id: 'p1' }] }]))
      .toEqual({ tipo: 'torneo' })
  })

  it('con rondas de grupo → la ronda de SU grupo', () => {
    const grupos = [
      { ronda_libre_id: 'r1', tournament_group_players: [{ player_id: 'p2' }] },
      { ronda_libre_id: 'r2', tournament_group_players: [{ player_id: 'p1' }, { player_id: 'p3' }] },
    ]
    expect(destinoDelScorer('p1', grupos)).toEqual({ tipo: 'ronda', rondaId: 'r2' })
  })

  it('con rondas de grupo pero el suyo sin ronda, o sin grupo → nada (su score no se vería)', () => {
    const grupos = [
      { ronda_libre_id: 'r1', tournament_group_players: [{ player_id: 'p2' }] },
      { ronda_libre_id: null, tournament_group_players: [{ player_id: 'p1' }] },
    ]
    expect(destinoDelScorer('p1', grupos)).toBeNull()
    expect(destinoDelScorer('p9', grupos)).toBeNull()
  })
})

describe('inscritoSinGrupo — por qué un inscrito no ve "Anotar mi score"', () => {
  const grupos = [
    { ronda_libre_id: 'r1', tournament_group_players: [{ player_id: 'p2' }] },
    { ronda_libre_id: null, tournament_group_players: [{ player_id: 'p1' }] },
  ]
  it('torneo con rondas de grupo y el jugador en ninguno → true', () => {
    expect(inscritoSinGrupo('p9', grupos)).toBe(true)
  })
  it('en un grupo (con o sin tarjeta) → false: el problema no es la asignación', () => {
    expect(inscritoSinGrupo('p1', grupos)).toBe(false)
    expect(inscritoSinGrupo('p2', grupos)).toBe(false)
  })
  it('torneo sin rondas de grupo (camino legacy, anota igual) → false', () => {
    expect(inscritoSinGrupo('p9', [])).toBe(false)
    expect(inscritoSinGrupo('p9', [{ ronda_libre_id: null, tournament_group_players: [] }])).toBe(false)
  })
})

describe('fetchScorerDeTarjetaDeGrupo (LB Open 02-dic: de la espera directo a la tarjeta del grupo)', () => {
  const grupos = [
    { ronda_libre_id: 'r1', tournament_group_players: [{ player_id: 'p1' }] },
    { ronda_libre_id: 'r2', tournament_group_players: [{ player_id: 'p2' }] },
  ]
  function conRonda(ronda: { codigo: string | null; estado: string | null; es_demo: boolean | null } | null) {
    mockFrom.mockImplementation((tabla: string) => {
      if (tabla === 'tournament_groups') {
        return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: grupos, error: null }) }
      }
      const q = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: ronda }) }
      return q
    })
  }

  it('la tarjeta del grupo del jugador', async () => {
    conRonda({ codigo: 'ABC123', estado: 'en_curso', es_demo: false })
    expect(await fetchScorerDeTarjetaDeGrupo(mockSupabase, 't1', 'p1')).toBe('/ronda-libre/ABC123/score')
  })

  it('jugador sin grupo: null (cae a la ficha)', async () => {
    conRonda({ codigo: 'ABC123', estado: 'en_curso', es_demo: false })
    expect(await fetchScorerDeTarjetaDeGrupo(mockSupabase, 't1', 'p9')).toBeNull()
  })

  it('ronda del grupo ya cerrada: null', async () => {
    conRonda({ codigo: 'ABC123', estado: 'finalizada', es_demo: false })
    expect(await fetchScorerDeTarjetaDeGrupo(mockSupabase, 't1', 'p1')).toBeNull()
  })

  it('ronda de demo: null', async () => {
    conRonda({ codigo: 'ABC123', estado: 'en_curso', es_demo: true })
    expect(await fetchScorerDeTarjetaDeGrupo(mockSupabase, 't1', 'p1')).toBeNull()
  })

  it('su grupo aún sin tarjeta (aunque otro grupo sí tenga): null', async () => {
    grupos[0].ronda_libre_id = null as unknown as string
    try {
      conRonda({ codigo: 'ABC123', estado: 'en_curso', es_demo: false })
      expect(await fetchScorerDeTarjetaDeGrupo(mockSupabase, 't1', 'p1')).toBeNull()
    } finally {
      grupos[0].ronda_libre_id = 'r1'
    }
  })

  it('propaga el error de lectura de los grupos', async () => {
    mockFrom.mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: null, error: { message: 'rls' } }) })
    await expect(fetchScorerDeTarjetaDeGrupo(mockSupabase, 't1', 'p1')).rejects.toThrow('rls')
  })
})
