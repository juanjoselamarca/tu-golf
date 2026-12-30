/**
 * loadRoundForPush — los hoyos de la ronda salen de la fuente única
 * (hoyosDeLaVuelta): una cancha de 9 jugada a 18 son dos vueltas (review I-1).
 */
import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const catalogo9 = [4, 4, 3, 4, 5, 4, 3, 4, 5].map((par, i) => ({ numero: i + 1, par, stroke_index: i + 1, recorrido: null }))
vi.mock('@/lib/data/course-holes', () => ({
  // Como el real: sin cancha ligada no hay catálogo.
  fetchHoyosDeLaRondaLibre: vi.fn(async (_c: unknown, ronda: { course_id: string | null }) => (ronda.course_id ? catalogo9 : [])),
}))
vi.mock('@/lib/data/ronda-libre', () => ({ fetchEquiposDeRondas: vi.fn(async () => new Map()) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

import { loadRoundForPush, loadRoundAccess, isRoundParticipant } from './round-snapshot'
import { fetchEquiposDeRondas } from '@/lib/data/ronda-libre'
import { captureError } from '@/lib/error-tracking'

type Respuesta = { data?: unknown[]; error?: { code: string; message: string } }

/** `rondas_libres` responde `row`; las demás tablas (torneo de la tarjeta, retiros) lo que diga `otras`, o vacío. */
function fakeAdmin(row: Record<string, unknown> | null, error: { code: string; message: string } | null = null, otras: Record<string, Respuesta> = {}) {
  const lista = (r: Respuesta) => {
    const chain = {
      select: () => chain, eq: () => chain, limit: () => chain,
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: r.data ?? [], error: r.error ?? null }).then(ok),
    }
    return chain
  }
  return {
    from: (table: string) => (table === 'rondas_libres'
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error }) }) }) }
      : lista(otras[table] ?? {})),
  } as unknown as SupabaseClient
}

const base = {
  id: 'r1', codigo: 'DOSV', course_name: 'Cancha 9', course_id: 'c9', holes: 18, estado: 'en_curso',
  formato_juego: 'stroke_play', modo_juego: 'gross', creador_id: null, admin_user_id: null, recorridos: null,
}

describe('loadRoundForPush — cancha de 9 hoyos jugada a 18', () => {
  it('el hoyo 12 puntúa con el par del 3 (segunda vuelta), no par 4', async () => {
    // Hoyo 1 (par 4) con 5 → +1. Hoyo 12 = hoyo 3 del catálogo (par 3) con 3 → E.
    // Con el catálogo tal cual, el 12 no existiría y caería a par 4 → -1 → total E (mal).
    const snap = await loadRoundForPush(fakeAdmin({
      ...base,
      ronda_libre_jugadores: [{ id: 'j1', nombre: 'Ana Silva', user_id: null, scores: { '1': 5, '12': 3 } }],
    }), 'DOSV')
    expect(snap?.players[0]).toEqual({ nombre: 'Ana Silva', vsPar: 1, holesCompleted: 2, totalHoles: 18 })
    expect(snap?.participants.playerIds).toEqual(['j1'])
  })

  it('sin cancha ligada: par 4 en todos los hoyos (mismo fallback que el marcador)', async () => {
    const snap = await loadRoundForPush(fakeAdmin({
      ...base, course_id: null, holes: 9,
      ronda_libre_jugadores: [{ id: 'j1', nombre: 'Ana Silva', user_id: null, scores: { '9': 6 } }],
    }), 'DOSV')
    expect(snap?.players[0]).toMatchObject({ vsPar: 2, holesCompleted: 1 })
  })

  it('scramble de 9 desde el 10 sin cancha ligada: cuenta los hoyos 10..18 del equipo (la vuelta neutra es 1..9)', async () => {
    vi.mocked(fetchEquiposDeRondas).mockResolvedValueOnce(new Map([['r1', [
      { id: 'e1', nombre: 'Los Tigres', handicap_equipo: 0, handicap_equipo_juego: null, jugadorIds: [], scores: { '10': 4, '11': 5 } },
    ]]]))
    const snap = await loadRoundForPush(fakeAdmin({
      ...base, course_id: null, holes: 9, hoyo_inicio: 10, formato_juego: 'scramble',
      ronda_libre_jugadores: [{ id: 'j1', nombre: 'Ana Silva', user_id: null, scores: {} }],
    }), 'BACK9')
    expect(snap?.players).toEqual([])
    expect(snap?.teams?.rows.user).toMatchObject([{ name: 'Los Tigres', thru: 2, gross: { strokes: 9, vsPar: 1 } }])
  })

  it('ronda inexistente → null', async () => {
    expect(await loadRoundForPush(fakeAdmin(null), 'NOPE')).toBeNull()
  })
})

describe('loadRoundForPush — hoyos cerrados por el grupo (un resumen por hoyo, LB Open 10-dic-2026)', () => {
  const sinCancha = { ...base, course_id: null, holes: 9 }
  const ana = (scores: Record<string, number>) => ({ id: 'j1', nombre: 'Ana Silva', user_id: null, scores, fuera_del_hoyo: {} })
  const beto = (scores: Record<string, number>) => ({ id: 'j2', nombre: 'Beto Soto', user_id: null, scores, fuera_del_hoyo: {} })
  const grupoDelTorneo = (statusDeBeto: string) => ({
    data: [{
      id: 'g1', ronda_libre_id: 'r1', name: 'Grupo 1',
      tournaments: { id: 't1', slug: 'lb-open', name: 'LB Open', formato_juego: 'stroke_play', format: null, status: 'in_progress', hole_count: 9, categories: [] },
      tournament_group_players: [
        { player_id: 'p1', jugador_ronda_id: 'j1', players: { status: 'confirmed', category_id: null } },
        { player_id: 'p2', jugador_ronda_id: 'j2', players: { status: statusDeBeto, category_id: null } },
      ],
    }],
  })

  it('cuenta los hoyos que tienen número en todas las tarjetas, no los del jugador más avanzado', async () => {
    const snap = await loadRoundForPush(fakeAdmin({ ...sinCancha, ronda_libre_jugadores: [ana({ '1': 4, '2': 5, '3': 4 }), beto({ '1': 4, '2': 5 })] }), 'X')
    expect(snap?.hoyosCerrados).toBe(2)
  })

  it('un WD del torneo no frena el resumen del grupo', async () => {
    const admin = fakeAdmin({ ...sinCancha, ronda_libre_jugadores: [ana({ '1': 4, '2': 5, '3': 4 }), beto({ '1': 4, '2': 5 })] }, null, { tournament_groups: grupoDelTorneo('withdrawn') })
    expect((await loadRoundForPush(admin, 'X'))?.hoyosCerrados).toBe(3)
  })

  it('un retirado de la Timba no frena el resumen desde el hoyo en que se retiró', async () => {
    const admin = fakeAdmin(
      { ...sinCancha, formato_juego: 'personalizado', ronda_libre_jugadores: [ana({ '1': 4, '2': 5, '3': 4 }), beto({ '1': 4, '2': 5 })] },
      null, { ronda_libre_retiros: { data: [{ jugador_id: 'j2', desde_hoyo: 3 }] } },
    )
    expect((await loadRoundForPush(admin, 'X'))?.hoyosCerrados).toBe(3)
  })

  it('si la lectura de retiros falla, cuenta sin retiros y lo reporta como warning', async () => {
    const admin = fakeAdmin(
      { ...sinCancha, ronda_libre_jugadores: [ana({ '1': 4, '2': 5, '3': 4 }), beto({ '1': 4, '2': 5 })] },
      null, { tournament_groups: { error: { code: 'ETIMEDOUT', message: 'fetch failed' } } },
    )
    expect((await loadRoundForPush(admin, 'X'))?.hoyosCerrados).toBe(2)
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'push.round-snapshot.retiros', level: 'warning' }))
  })

  it('scramble: cuenta los hoyos que cerraron todos los equipos', async () => {
    vi.mocked(fetchEquiposDeRondas).mockResolvedValueOnce(new Map([['r1', [
      { id: 'e1', nombre: 'Los Tigres', handicap_equipo: 0, handicap_equipo_juego: null, jugadorIds: ['j1'], scores: { '1': 4, '2': 5, '3': 3 } },
      { id: 'e2', nombre: 'Las Águilas', handicap_equipo: 0, handicap_equipo_juego: null, jugadorIds: ['j2'], scores: { '1': 5 } },
    ] as never]]))
    const snap = await loadRoundForPush(fakeAdmin({ ...sinCancha, formato_juego: 'scramble', ronda_libre_jugadores: [ana({}), beto({})] }), 'X')
    expect(snap?.hoyosCerrados).toBe(1)
  })
})

describe('loadRoundForPush — the teams of a shared-ball round', () => {
  const jugador = (id: string, over: object = {}) =>
    ({ id, nombre: id, user_id: null, scores: {}, fuera_del_hoyo: {}, handicap: 9, handicap_de_inscripcion: false, ...over })
  const equipo = (id: string, over: object = {}) =>
    ({ id, nombre: id, handicap_equipo: 9, handicap_equipo_juego: 9, jugadorIds: [], scores: { '1': 5, '2': 5 }, ...over })
  const scramble = { ...base, course_id: null, holes: 9, formato_juego: 'scramble', modo_juego: 'neto', ronda_equipos: [], ronda_libre_jugadores: [jugador('j1'), jugador('j2')] }
  const load = (row: object, equipos: object[], userId?: string) => {
    vi.mocked(fetchEquiposDeRondas).mockResolvedValueOnce(new Map([['r1', equipos as never]]))
    return loadRoundForPush(fakeAdmin({ ...scramble, ...row }), 'X', userId)
  }

  // Decision of Juanjo (28-dec): who has no account sees the net too, on the page and in the notification.
  it('net with the handicap of the players: who has no account reads the same net', async () => {
    const teams = (await load({}, [equipo('e1')]))?.teams
    expect(teams?.rows.user[0]).toMatchObject({ thru: 2, gross: { strokes: 10, vsPar: 2 }, netVsPar: 0 })
    expect(teams?.rows.device[0]).toMatchObject({ gross: { strokes: 10, vsPar: 2 }, netVsPar: 0 })
    expect(teams?.rows.device[0].netHidden).toBeUndefined()
    expect(teams?.rows.device).toEqual(teams?.rows.user)
  })

  it('net, its course without holes (no SI): everybody reads the gross table, like the page of the round', async () => {
    const { fetchHoyosDeLaRondaLibre } = await import('@/lib/data/course-holes')
    vi.mocked(fetchHoyosDeLaRondaLibre).mockResolvedValueOnce([])
    const teams = (await load({ course_id: 'c-vacia' }, [equipo('e1', { handicap_origen: 'club' })]))?.teams
    expect(teams?.rows.user[0]).toMatchObject({ gross: { strokes: 10, vsPar: 2 }, netVsPar: null, netHidden: true })
    expect(teams?.rows.device).toEqual(teams?.rows.user)
  })

  it('net: the holes are read failing closed; a failed read stops the push, never an invented SI', async () => {
    const { fetchHoyosDeLaRondaLibre } = await import('@/lib/data/course-holes')
    vi.mocked(fetchHoyosDeLaRondaLibre).mockClear()
    await load({}, [equipo('e1')])
    expect(vi.mocked(fetchHoyosDeLaRondaLibre).mock.calls[0][3]).toEqual({ lanzarSiFalla: true })
    vi.mocked(fetchHoyosDeLaRondaLibre).mockRejectedValueOnce(new Error('statement timeout'))
    // Without `load`: its queued teams would leak to the next test (the push stops before reading them).
    await expect(loadRoundForPush(fakeAdmin({ ...scramble, course_id: 'c9' }), 'X')).rejects.toThrow('statement timeout')
  })

  it('gross: there is no net to hide', async () => {
    const teams = (await load({ modo_juego: 'gross' }, [equipo('e1')]))?.teams
    expect(teams?.rows.device).toEqual(teams?.rows.user)
  })

  it('teams that could not be read stop the push: a final without scores is never told', async () => {
    vi.mocked(fetchEquiposDeRondas).mockRejectedValueOnce(new Error('statement timeout'))
    await expect(loadRoundForPush(fakeAdmin({ ...scramble, estado: 'finalizada' }), 'X')).rejects.toThrow('statement timeout')
  })

  it('net with a handicap the club gave to the team, or of a tournament: both read the net', async () => {
    const club = (await load({}, [equipo('e1', { handicap_origen: 'club' })]))?.teams
    expect(club?.rows.device[0].netVsPar).toBe(0)
    const inscripcion = { ronda_libre_jugadores: [jugador('j1', { handicap_de_inscripcion: true }), jugador('j2', { handicap_de_inscripcion: true })] }
    expect((await load(inscripcion, [equipo('e1')]))?.teams?.rows.device[0].netVsPar).toBe(0)
  })

  it('knows which teams the phone that asks scores; without knowing it, all of them', async () => {
    const equipos = [equipo('e1', { handicap_origen: 'club' }), equipo('e2', { handicap_origen: 'club' })]
    const row = { admin_mode: false, ronda_equipos: [
      { id: 'e1', handicap_origen: 'club', anotador_user_id: 'u-ana' }, { id: 'e2', handicap_origen: 'club', anotador_user_id: 'u-pedro' },
    ] }
    expect([...(await load(row, equipos, 'u-pedro'))!.teams!.scoredByCaller]).toEqual(['e2'])
    expect([...(await load(row, equipos))!.teams!.scoredByCaller]).toEqual(['e1', 'e2'])
  })

  it('a round where each player has a card has no teams', async () => {
    const snap = await loadRoundForPush(fakeAdmin({ ...scramble, formato_juego: 'best_ball' }), 'X')
    expect(snap?.teams).toBeNull()
    expect(snap?.players).toHaveLength(2)
  })
})

describe('loadRoundAccess — quien anota un equipo desde su celular puede avisar', () => {
  const equipos = [
    { id: 'e1', handicap_origen: 'club', anotador_user_id: 'u-creador' },
    { id: 'e2', handicap_origen: 'club', anotador_user_id: 'u-pedro' },
    { id: 'e3', handicap_origen: 'club', anotador_user_id: null },
  ]
  const fila = { estado: 'en_curso', creador_id: 'u-creador', admin_user_id: null, formato_juego: 'scramble', ronda_libre_jugadores: [{ id: 'j1', user_id: 'u-creador' }] }

  it('un celular por equipo: el anotador de un equipo de club participa; un extraño no', async () => {
    const access = await loadRoundAccess(fakeAdmin({ ...fila, admin_mode: false, ronda_equipos: equipos }), 'X')
    expect(access?.participants.teamScorerUserIds).toEqual(['u-creador', 'u-pedro'])
    expect(isRoundParticipant(access!, 'u-pedro')).toBe(true)
    expect(isRoundParticipant(access!, 'u-extrano')).toBe(false)
  })

  it('ronda de un celular (admin_mode): un anotador anotado en la fila no gana el permiso (la RPC tampoco lo deja escribir)', async () => {
    const access = await loadRoundAccess(fakeAdmin({ ...fila, admin_mode: true, ronda_equipos: equipos }), 'X')
    expect(access?.participants.teamScorerUserIds).toEqual([])
    expect(isRoundParticipant(access!, 'u-pedro')).toBe(false)
  })

  it('ronda sin equipos: sin anotadores', async () => {
    const access = await loadRoundAccess(fakeAdmin({ ...fila, formato_juego: 'stroke_play', admin_mode: false, ronda_equipos: [] }), 'X')
    expect(access?.participants.teamScorerUserIds).toEqual([])
  })
})

describe('lectura con error: se lanza, nunca un 404 silencioso (revisión Fable PR4)', () => {
  const columnaFaltante = { code: '42703', message: 'column ronda_equipos_1.anotador_user_id does not exist' }
  it('loadRoundAccess lanza con el código del error', async () => {
    await expect(loadRoundAccess(fakeAdmin(null, columnaFaltante), 'X')).rejects.toThrow(/loadRoundAccess: 42703/)
  })
  it('loadRoundForPush lanza con el código del error', async () => {
    await expect(loadRoundForPush(fakeAdmin(null, columnaFaltante), 'X')).rejects.toThrow(/loadRoundForPush: 42703/)
  })
  it('sin error y sin fila: null (la ronda de verdad no existe)', async () => {
    expect(await loadRoundAccess(fakeAdmin(null), 'X')).toBeNull()
    expect(await loadRoundForPush(fakeAdmin(null), 'X')).toBeNull()
  })
})
