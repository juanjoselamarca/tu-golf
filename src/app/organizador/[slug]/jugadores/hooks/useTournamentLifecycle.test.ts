// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

// ─── Mock de supabase que registra los inserts por tabla ───
//
// Cada nodo del builder es "thenable" (resuelve a { data, error }) para soportar
// tanto los awaits directos (`.eq()`, `.insert(rows)`) como las cadenas que
// terminan en `.single()`. Los inserts se acumulan en `inserts[tabla]` y
// `.select().single()` devuelve un id secuencial por tabla.

interface Recorded {
  inserts: Record<string, unknown[]>
}

function makeSupabase(rec: Recorded) {
  const counters: Record<string, number> = {}
  let lastInsertTable = ''

  function node(table: string, resolved: { data: unknown; error: unknown }): any {
    const result = Promise.resolve(resolved)
    return {
      // chainables — devuelven otro nodo que resuelve a lista vacía por defecto
      select: () => node(table, { data: [], error: null }),
      eq: () => node(table, { data: [], error: null }),
      in: () => node(table, { data: [], error: null }),
      order: () => node(table, { data: [], error: null }),
      // single() resuelve a la fila configurada (id secuencial para inserts)
      single: () => {
        if (table === lastInsertTable) {
          counters[table] = (counters[table] ?? 0) + 1
          return Promise.resolve({ data: { id: `${table}-${counters[table]}` }, error: null })
        }
        return result
      },
      // permite await directo del nodo
      then: (onF: (v: unknown) => unknown) => result.then(onF),
    }
  }

  return {
    auth: { getUser: async () => ({ data: { user: { id: 'creador-1' } } }) },
    from: (table: string) => ({
      select: () => node(table, { data: [], error: null }),
      update: () => node(table, { data: null, error: null }),
      insert: (payload: unknown) => {
        rec.inserts[table] = rec.inserts[table] ?? []
        const rows = Array.isArray(payload) ? payload : [payload]
        rec.inserts[table].push(...rows)
        lastInsertTable = table
        return node(table, { data: null, error: null })
      },
    }),
  }
}

const recorded: Recorded = { inserts: {} }
const pushMock = vi.fn()

vi.mock('@/lib/supabase', () => ({
  createClient: () => makeSupabase(recorded),
}))
const replaceMock = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, replace: replaceMock }) }))
const { confirmMock, showErrorMock } = vi.hoisted(() => ({
  confirmMock: vi.fn(async (_o: { description: string }) => true),
  showErrorMock: vi.fn(),
}))
vi.mock('@/hooks/useToast', () => ({
  useToast: () => ({ showError: showErrorMock, showSuccess: vi.fn() }),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useConfirmModal', () => ({
  useConfirmModal: () => ({
    confirm: confirmMock,
    modalProps: { isOpen: false, onConfirm: vi.fn(), onCancel: vi.fn(), title: '', description: '', confirmText: '', variant: 'warning' as const },
  }),
}))

import { startedTournamentDeleteConfirm, useTournamentLifecycle } from './useTournamentLifecycle'
import type { ConfirmOptions } from '@/hooks/useConfirmModal'
import type { Player, Tournament, TournamentGroup } from '../types'

function buildArgs(format: string | undefined) {
  const tournament = {
    id: 't1',
    name: 'Test',
    slug: 'test',
    course_id: 'c1',
    status: 'inscripcion',
    format,
    courses: { slope_rating: 113, course_rating: 72, par_total: 72, nombre: 'Cancha' },
    hole_count: 18,
  } as unknown as Tournament

  const players: Player[] = [
    { id: 'p1', user_id: 'u1', handicap_at_registration: 99, status: 'approved', profiles: { name: 'Ana', indice: 10 }, categories: null },
    { id: 'p2', user_id: 'u2', handicap_at_registration: 99, status: 'approved', profiles: { name: 'Beto', indice: 20 }, categories: null },
  ]

  const groups: TournamentGroup[] = [
    {
      id: 'g1',
      name: 'Equipo 1',
      tee_time: null,
      sort_order: 0,
      ronda_libre_id: null,
      players: [
        { id: 'gp1', player_id: 'p1', playerName: 'Ana' },
        { id: 'gp2', player_id: 'p2', playerName: 'Beto' },
      ],
    },
  ]

  return { tournament, tournamentStatus: tournament.status, players, groups, gruposCargados: true, categorias: [], setTournamentStatus: vi.fn() }
}

/**
 * Variante parametrizable: `sizes` = jugadores por grupo (ej. [3] = un grupo de 3;
 * [2, 0] = uno de 2 + uno vacío). Todos los jugadores quedan asignados a su grupo.
 */
function buildArgsSizes(format: string, sizes: number[]) {
  const tournament = {
    id: 't1', name: 'Test', slug: 'test', course_id: 'c1', status: 'inscripcion', format,
    courses: { slope_rating: 113, course_rating: 72, par_total: 72, nombre: 'Cancha' },
    hole_count: 18,
  } as unknown as Tournament

  const players: Player[] = []
  const groups: TournamentGroup[] = []
  let n = 0
  sizes.forEach((size, gi) => {
    const groupPlayers: TournamentGroup['players'] = []
    for (let i = 0; i < size; i++) {
      n++
      const id = `p${n}`
      players.push({ id, user_id: `u${n}`, handicap_at_registration: 99, status: 'approved', profiles: { name: `J${n}`, indice: 10 }, categories: null } as unknown as Player)
      groupPlayers.push({ id: `gp${n}`, player_id: id, playerName: `J${n}` })
    }
    groups.push({ id: `g${gi + 1}`, name: `Equipo ${gi + 1}`, tee_time: null, sort_order: gi, ronda_libre_id: null, players: groupPlayers })
  })

  return { tournament, tournamentStatus: tournament.status, players, groups, gruposCargados: true, categorias: [], setTournamentStatus: vi.fn() }
}

// TODO: lógica movida a /api/torneos/[slug]/start/route.ts — reescribir como tests del API
describe.skip('useTournamentLifecycle.handleStartTournament — productor de equipos', () => {
  beforeEach(() => {
    recorded.inserts = {}
    pushMock.mockClear()
    replaceMock.mockClear()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('scramble: crea ronda_equipos con handicap USGA + miembros ordenados + formato_juego en la ronda', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgs('scramble')))
    await act(async () => {
      await result.current.handleStartTournament()
    })

    // La ronda lleva formato_juego para que score-grupo enganche el equipo.
    const ronda = recorded.inserts['rondas_libres']?.[0] as { formato_juego?: string }
    expect(ronda?.formato_juego).toBe('scramble')

    // Se creó exactamente un ronda_equipos con el handicap canónico (0.35*10 + 0.15*20 = 6.5).
    const equipos = recorded.inserts['ronda_equipos'] as Array<{ nombre: string; handicap_equipo: number | null; ronda_id: string }>
    expect(equipos).toHaveLength(1)
    expect(equipos[0].nombre).toBe('Equipo 1')
    expect(equipos[0].handicap_equipo).toBe(6.5)

    // Dos miembros, ordenados, apuntando a los ronda_libre_jugadores creados.
    const miembros = recorded.inserts['ronda_equipo_jugadores'] as Array<{ jugador_id: string; orden: number; equipo_id: string }>
    expect(miembros).toHaveLength(2)
    expect(miembros.map((m) => m.orden)).toEqual([0, 1])
    expect(miembros.every((m) => m.equipo_id === 'ronda_equipos-1')).toBe(true)
    expect(miembros[0].jugador_id).toBe('ronda_libre_jugadores-1')
    expect(miembros[1].jugador_id).toBe('ronda_libre_jugadores-2')

    // Los jugadores llevan su handicap resuelto (índice).
    const jugadores = recorded.inserts['ronda_libre_jugadores'] as Array<{ handicap: number }>
    expect(jugadores.map((j) => j.handicap)).toEqual([10, 20])
  })

  it('formato individual: NO crea ronda_equipos y la ronda no lleva formato_juego', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgs('stroke_play')))
    await act(async () => {
      await result.current.handleStartTournament()
    })

    expect(recorded.inserts['ronda_equipos']).toBeUndefined()
    expect(recorded.inserts['ronda_equipo_jugadores']).toBeUndefined()
    const ronda = recorded.inserts['rondas_libres']?.[0] as { formato_juego?: string }
    expect(ronda?.formato_juego).toBeUndefined()
    // Path individual byte-idéntico: ronda_libre_jugadores no lleva handicap.
    const jugadores = recorded.inserts['ronda_libre_jugadores'] as Array<{ handicap?: number }>
    expect(jugadores.every((j) => j.handicap === undefined)).toBe(true)
  })

  it('invitado (sin cuenta) en individual: ronda_libre_jugador lleva su nombre y handicap', async () => {
    // Invitado: user_id undefined, sin profiles, nombre + índice tipeados por el
    // organizador. A diferencia del jugador registrado (path byte-idéntico sin
    // handicap), el invitado SÍ lleva su índice a ronda_libre_jugadores para que
    // el leaderboard individual calcule su neto (no tiene profiles.indice).
    const tournament = {
      id: 't1', name: 'Test', slug: 'test', course_id: 'c1', status: 'inscripcion', format: 'stroke_play',
      courses: { slope_rating: 113, course_rating: 72, par_total: 72, nombre: 'Cancha' }, hole_count: 18,
    } as unknown as Tournament
    const players = [
      { id: 'p1', user_id: undefined, player_name: 'Invitado Uno', handicap_at_registration: 15, status: 'approved', profiles: null, categories: null },
    ] as unknown as Player[]
    const groups: TournamentGroup[] = [
      { id: 'g1', name: 'Grupo 1', tee_time: null, sort_order: 0, ronda_libre_id: null,
        players: [{ id: 'gp1', player_id: 'p1', playerName: 'Invitado Uno' }] },
    ]
    const { result } = renderHook(() =>
      useTournamentLifecycle({ tournament, tournamentStatus: tournament.status, players, groups, gruposCargados: true, categorias: [], setTournamentStatus: vi.fn() }),
    )
    await act(async () => { await result.current.handleStartTournament() })

    const jugadores = recorded.inserts['ronda_libre_jugadores'] as Array<{ nombre: string; user_id: string | null; handicap?: number }>
    expect(jugadores).toHaveLength(1)
    expect(jugadores[0].nombre).toBe('Invitado Uno') // su nombre, no el literal 'Jugador'
    expect(jugadores[0].user_id).toBeNull()
    expect(jugadores[0].handicap).toBe(15) // índice escrito aun en individual → neto correcto
  })

  it('best_ball: crea equipos (handicap_equipo null) + miembros + formato_juego + handicaps por jugador', async () => {
    // best_ball materializa la membresía del equipo igual que scramble/foursome,
    // pero NO almacena handicap de equipo: cada jugador juega con su propio course
    // handicap. El scorer (BestBallTeamCard) y el leaderboard (fetchBestBallTeams)
    // leen los scores individuales y toman la mejor bola neta por hoyo.
    const { result } = renderHook(() => useTournamentLifecycle(buildArgs('best_ball')))
    await act(async () => {
      await result.current.handleStartTournament()
    })

    // La ronda lleva formato_juego para que score-grupo cargue teamEquipos.
    const ronda = recorded.inserts['rondas_libres']?.[0] as { formato_juego?: string }
    expect(ronda?.formato_juego).toBe('best_ball')

    // Un ronda_equipos por grupo, SIN handicap de equipo (cada jugador con el suyo).
    const equipos = recorded.inserts['ronda_equipos'] as Array<{ nombre: string; handicap_equipo: number | null }>
    expect(equipos).toHaveLength(1)
    expect(equipos[0].nombre).toBe('Equipo 1')
    expect(equipos[0].handicap_equipo).toBeNull()

    // Miembros ordenados.
    const miembros = recorded.inserts['ronda_equipo_jugadores'] as Array<{ jugador_id: string; orden: number }>
    expect(miembros).toHaveLength(2)
    expect(miembros.map((m) => m.orden)).toEqual([0, 1])

    // Cada jugador lleva su índice en ronda_libre_jugadores (lo convierte el scorer
    // a course handicap; el leaderboard usa el mismo resolverCourseHandicap).
    const jugadores = recorded.inserts['ronda_libre_jugadores'] as Array<{ handicap?: number }>
    expect(jugadores.map((j) => j.handicap)).toEqual([10, 20])
  })
})

// TODO: validación movida al server — reescribir como tests del API
describe.skip('useTournamentLifecycle.handleStartTournament — validación de tamaño de equipo', () => {
  beforeEach(() => {
    recorded.inserts = {}
    pushMock.mockClear()
    replaceMock.mockClear()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  // Bloqueado = no se crea NINGUNA ronda (se corta antes de materializar).
  const fueBloqueado = () =>
    recorded.inserts['rondas_libres'] === undefined && recorded.inserts['ronda_equipos'] === undefined

  it('foursome con 3 jugadores → BLOQUEA el inicio (debe ser exactamente 2)', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('foursome', [3])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(fueBloqueado()).toBe(true)
  })

  it('foursome con exactamente 2 → permite iniciar', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('foursome', [2])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(recorded.inserts['ronda_equipos']).toHaveLength(1)
  })

  it('scramble con 5 jugadores → BLOQUEA (máximo 4)', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('scramble', [5])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(fueBloqueado()).toBe(true)
  })

  it('scramble con 1 jugador → BLOQUEA (mínimo 2)', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('scramble', [1])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(fueBloqueado()).toBe(true)
  })

  it('scramble con 3 jugadores → permite (rango 2-4)', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('scramble', [3])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(recorded.inserts['ronda_equipos']).toHaveLength(1)
  })

  it('best_ball con 4 jugadores → permite (rango 2-4)', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('best_ball', [4])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(recorded.inserts['ronda_equipos']).toHaveLength(1)
  })

  it('un grupo bien (2) y otro mal (3) → BLOQUEA todo el inicio sin efectos colaterales', async () => {
    const args = buildArgsSizes('foursome', [2, 3])
    const { result } = renderHook(() => useTournamentLifecycle(args))
    await act(async () => { await result.current.handleStartTournament() })
    expect(fueBloqueado()).toBe(true)
    // Bloqueo limpio: no se tocó el estado del torneo ni se navegó.
    expect(args.setTournamentStatus).not.toHaveBeenCalled()
    expect(pushMock).not.toHaveBeenCalled()
    expect(replaceMock).not.toHaveBeenCalled()
  })

  it('grupo vacío (0) se ignora: no bloquea si los demás están bien', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('foursome', [2, 0])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(recorded.inserts['ronda_equipos']).toHaveLength(1)
  })

  it('formato individual (stroke_play) con 3 en un grupo → NO valida tamaño, inicia normal', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [3])))
    await act(async () => { await result.current.handleStartTournament() })
    // Individual: crea ronda pero NO ronda_equipos, y nunca bloquea por tamaño.
    expect(recorded.inserts['rondas_libres']).toHaveLength(1)
    expect(recorded.inserts['ronda_equipos']).toBeUndefined()
  })
})

// El panel muestra el motivo ANTES de apretar "Iniciar" con la MISMA función que
// la ruta de inicio (caso LB OPEN: scramble con 5 jugadores, cada uno en su grupo).
describe('useTournamentLifecycle — motivo para no iniciar', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  it('LB OPEN: scramble con 5 jugadores, uno por grupo → motivo de tamaño de equipo y no llama a la API', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('scramble', [1, 1, 1, 1, 1])))
    expect(result.current.motivoNoIniciar).toMatch(/^Tamaño de equipo incorrecto\./)
    await act(async () => { await result.current.handleStartTournament() })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('jugador aprobado sin grupo → lo nombra', () => {
    const args = buildArgsSizes('stroke_play', [1])
    args.players.push({ id: 'px', user_id: undefined, player_name: 'Invitado Uno', handicap_at_registration: 10, status: 'approved', profiles: null, categories: null })
    const { result } = renderHook(() => useTournamentLifecycle(args))
    expect(result.current.motivoNoIniciar).toBe('Jugadores sin grupo: Invitado Uno. Asigna a un grupo antes de iniciar.')
  })

  it('retirados y descalificados no cuentan: ni como sin grupo ni en el total', () => {
    const args = buildArgsSizes('scramble', [2])
    args.players.push(
      { id: 'pw', handicap_at_registration: 10, status: 'withdrawn', profiles: { name: 'WD', indice: 1 }, categories: null },
      { id: 'pd', handicap_at_registration: 10, status: 'disqualified', profiles: { name: 'DQ', indice: 1 }, categories: null },
    )
    // El retirado sigue en el grupo: no debe volver el equipo de 3.
    args.groups[0].players.push({ id: 'gpw', player_id: 'pw', playerName: 'WD' })
    const { result } = renderHook(() => useTournamentLifecycle(args))
    expect(result.current.motivoNoIniciar).toBeNull()
    expect(result.current.aprobadosCount).toBe(2)
  })

  it('formato_juego manda sobre format (igual que resolveFormatoJuego en la ruta)', () => {
    const args = buildArgsSizes('stroke_play', [5])
    args.tournament.formato_juego = 'scramble'
    const { result } = renderHook(() => useTournamentLifecycle(args))
    expect(result.current.motivoNoIniciar).toMatch(/^Tamaño de equipo incorrecto\./)
  })

  it('con los grupos sin cargar (o con la lectura fallida) no inventa "jugadores sin grupo": decide la ruta', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    const args = buildArgsSizes('stroke_play', [1])
    const { result } = renderHook(() => useTournamentLifecycle({ ...args, groups: [], gruposCargados: false }))
    expect(result.current.motivoNoIniciar).toBeNull()
    await act(async () => { await result.current.handleStartTournament() })
    expect(fetchMock).toHaveBeenCalledWith('/api/torneos/test/start', expect.objectContaining({ method: 'POST' }))
  })

  it('sin tee en neto WHS: el motivo pre-clic es el mismo de la hoja y la ruta; sin los tees leídos no afirma nada', () => {
    const args = buildArgsSizes('stroke_play', [2])
    Object.assign(args.tournament, { modo_juego: 'neto', hcp_calc_mode: 'whs', tees: null })
    const tee = { id: 't-blanco', nombre: 'Blanco', rating: 71.6, slope: 137, yardaje_total: null, genero: 'M' }
    args.players[0].tee_id = 't-blanco'
    const conTees = { ...args, courseTees: [tee], teesCargados: true }
    expect(renderHook(() => useTournamentLifecycle(conTees)).result.current.motivoNoIniciar).toMatch(/^Falta el tee de .+ · Sin tee no hay HCP para su neto$/)
    expect(renderHook(() => useTournamentLifecycle({ ...conTees, teesCargados: false })).result.current.motivoNoIniciar).toBeNull()
  })

  it('pendientes y en lista de espera no cuentan como aprobados', () => {
    const args = buildArgsSizes('stroke_play', [2])
    args.players.push(
      { id: 'pp', handicap_at_registration: 10, status: 'pending', profiles: { name: 'Pend', indice: 1 }, categories: null },
      { id: 'pl', handicap_at_registration: 10, status: 'waitlist', profiles: { name: 'Espera', indice: 1 }, categories: null },
    )
    const { result } = renderHook(() => useTournamentLifecycle(args))
    expect(result.current.motivoNoIniciar).toBeNull()
    expect(result.current.aprobadosCount).toBe(2)
  })

  it('LB Open: hándicap del comité por pareja → el panel deja iniciar con una fijada y otra calculada; fuera de rango, no', () => {
    const args = buildArgsSizes('scramble', [2, 2])
    args.groups[0].handicap_comite = 7
    expect(renderHook(() => useTournamentLifecycle(args)).result.current.motivoNoIniciar).toBeNull()
    args.groups[0].handicap_comite = 37
    expect(renderHook(() => useTournamentLifecycle(args)).result.current.motivoNoIniciar).toBe(
      'El hándicap del comité de "Equipo 1" va de 0 a 36, sin decimales.',
    )
  })

  it('LB Open: el equipo con hándicap del comité no usa la configuración; el que no lo tiene sí la necesita', () => {
    // `handicapsDeEquipoDelComite` juega el número del comité tal cual (18 hoyos o copa de 9): no lee los %.
    const args = buildArgsSizes('scramble', [2, 2])
    ;(args.tournament as unknown as { team_config: unknown }).team_config = { handicap: { modo: 'personalizado', porcentajes: [35, 25, 15] } }
    args.groups.forEach((g) => { g.handicap_comite = 7 })
    expect(renderHook(() => useTournamentLifecycle(args)).result.current.motivoNoIniciar).toBeNull()
    args.groups[1].handicap_comite = null
    expect(renderHook(() => useTournamentLifecycle(args)).result.current.motivoNoIniciar).toMatch(/personalizado/)
  })

  it('LB Open: anotador en un grupo y no en el otro → el panel lo dice antes de apretar (igual que la ruta)', () => {
    const args = buildArgsSizes('stroke_play', [2, 2])
    args.groups[0].anotador_user_id = 'u1'
    expect(renderHook(() => useTournamentLifecycle(args)).result.current.motivoNoIniciar).toBe(
      'Falta el anotador de "Equipo 2". Si un grupo tiene anotador, todos lo tienen.',
    )
  })

  it('el organizador puede ser el anotador (el panel le pasa organizer_id al motivo)', () => {
    const args = buildArgsSizes('stroke_play', [2])
    ;(args.tournament as unknown as { organizer_id: string }).organizer_id = 'u-org'
    args.groups[0].anotador_user_id = 'u-org'
    expect(renderHook(() => useTournamentLifecycle(args)).result.current.motivoNoIniciar).toBeNull()
  })

  it('hoyo de salida 10 → motivo (el board todavía cuenta desde el 1, PR3)', () => {
    const args = buildArgsSizes('stroke_play', [2])
    ;(args.tournament as unknown as { hoyo_inicio: number }).hoyo_inicio = 10
    expect(renderHook(() => useTournamentLifecycle(args)).result.current.motivoNoIniciar).toMatch(/hoyo 1/)
  })

  it('sin jugadores aprobados → motivo y no llama a la API', async () => {
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [])))
    expect(result.current.motivoNoIniciar).toBe('Se necesitan al menos 2 jugadores aprobados')
    await act(async () => { await result.current.handleStartTournament() })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('todo en orden → sin motivo y llama a la ruta de inicio', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('scramble', [4])))
    expect(result.current.motivoNoIniciar).toBeNull()
    await act(async () => { await result.current.handleStartTournament() })
    expect(fetchMock).toHaveBeenCalledWith('/api/torneos/test/start', expect.objectContaining({ method: 'POST' }))
  })
})

// ── Aviso de jugadores sin índice (plan 2026-11-16 §3) ─────────────────────────
describe('useTournamentLifecycle — confirmación con jugadores sin índice', () => {
  const fetchMock = vi.fn()
  const respuesta = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body })
  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
  const vistosDel = (n: number) => JSON.parse(posts()[n][1].body).sinIndiceVistos
  beforeEach(() => {
    fetchMock.mockReset()
    confirmMock.mockReset().mockResolvedValue(true)
    showErrorMock.mockReset()
    pushMock.mockReset()
    replaceMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  it('hay sin índice → UN solo modal que los nombra, y el POST lleva los vistos', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [{ id: 'p2', nombre: 'Beto' }] }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const args = buildArgsSizes('stroke_play', [2])
    args.tournament.hcp_calc_mode = 'whs'
    const { result } = renderHook(() => useTournamentLifecycle(args))
    await act(async () => { await result.current.handleStartTournament() })

    expect(fetchMock.mock.calls[0]).toEqual(['/api/torneos/test/start', { method: 'GET' }])
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(confirmMock.mock.calls[0][0].description).toBe(
      'Sin índice: Beto. Jugará con índice 0. Corrígelo en la lista de jugadores. ¿Iniciar con 2 jugadores? Se crearán las rondas para todos.',
    )
    expect(posts()).toHaveLength(1)
    expect(vistosDel(0)).toEqual(['p2'])
    expect(replaceMock).toHaveBeenCalledWith('/organizador/test/jugadores?paso=en_juego')
  })

  it('desde la hoja «Iniciar torneo» que ya nombró a los sin índice → sin segundo modal', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [{ id: 'p2', nombre: 'Beto' }] }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament(['p2']) })
    expect(confirmMock).not.toHaveBeenCalled()
    expect(vistosDel(0)).toEqual(['p2'])
    expect(replaceMock).toHaveBeenCalledWith('/organizador/test/jugadores?paso=en_juego')
  })

  it('desde la hoja sin modal: la hoja NO se cierra (muestra «Iniciando…»; al iniciar se cierra sola)', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [] }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const cerrarHoja = vi.fn()
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament([], cerrarHoja) })
    expect(cerrarHoja).not.toHaveBeenCalled()
    expect(posts()).toHaveLength(1)
  })

  it('si hay que confirmar con el modal, la hoja se cierra antes de mostrarlo', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [{ id: 'p2', nombre: 'Beto' }] }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const orden: string[] = []
    confirmMock.mockImplementationOnce(async () => { orden.push('modal'); return true })
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament([], () => orden.push('cerrar')) })
    expect(orden).toEqual(['cerrar', 'modal'])
  })

  it('el servidor ve un sin índice que la hoja no mostró → se confirma con el modal', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [{ id: 'p2', nombre: 'Beto' }] }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament([]) })
    expect(confirmMock).toHaveBeenCalledTimes(1)
  })

  it('un evento de click como argumento no cuenta como hoja vista', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [] }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament({ type: 'click' } as unknown as string[]) })
    expect(confirmMock).toHaveBeenCalledTimes(1)
  })

  it('mientras consulta al servidor el botón dice Preparando, no Iniciando', async () => {
    let soltarGet: (r: unknown) => void = () => {}
    fetchMock.mockReturnValueOnce(new Promise((r) => { soltarGet = r }))
    confirmMock.mockResolvedValueOnce(false)
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    let pendiente: Promise<void> = Promise.resolve()
    act(() => { pendiente = result.current.handleStartTournament() })
    await waitFor(() => expect(result.current.preparandoInicio).toBe(true))
    expect(result.current.starting).toBe(false)
    await act(async () => { soltarGet(respuesta(200, { motivo: null, sinIndice: [] })); await pendiente })
    expect(result.current.preparandoInicio).toBe(false)
    expect(result.current.starting).toBe(false)
  })

  it('doble toque en «Iniciar torneo» (dos llamadas en el mismo cuadro) → un solo inicio; liberado al terminar', async () => {
    let soltarGet: (r: unknown) => void = () => {}
    fetchMock
      .mockReturnValueOnce(new Promise((r) => { soltarGet = r }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    let primero: Promise<void> = Promise.resolve()
    let segundo: Promise<void> = Promise.resolve()
    act(() => {
      primero = result.current.handleStartTournament([])
      segundo = result.current.handleStartTournament([])
    })
    await act(async () => { soltarGet(respuesta(200, { motivo: null, sinIndice: [] })); await primero; await segundo })
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'GET')).toHaveLength(1)
    expect(posts()).toHaveLength(1)
    // Terminado (aquí con éxito), el candado se suelta: un nuevo intento vuelve a consultar al servidor.
    fetchMock.mockResolvedValueOnce(respuesta(200, { motivo: 'x' }))
    await act(async () => { await result.current.handleStartTournament([]) })
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'GET')).toHaveLength(2)
  })

  it('nadie sin índice → el modal de siempre, sin aviso', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [] }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(confirmMock.mock.calls[0][0].description).toBe('¿Iniciar con 2 jugadores? Se crearán las rondas para todos.')
    expect(vistosDel(0)).toEqual([])
  })

  it('409 confirmar-sin-indice → vuelve a preguntar con la lista nueva y reintenta con ella', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [] }))
      .mockResolvedValueOnce(respuesta(409, { codigo: 'confirmar-sin-indice', sinIndice: [{ id: 'p9', nombre: 'Carla' }], error: 'x' }))
      .mockResolvedValueOnce(respuesta(200, { success: true }))
    const args = buildArgsSizes('stroke_play', [2])
    args.tournament.hcp_calc_mode = 'raw'
    const { result } = renderHook(() => useTournamentLifecycle(args))
    await act(async () => { await result.current.handleStartTournament() })

    expect(confirmMock).toHaveBeenCalledTimes(2)
    expect(confirmMock.mock.calls[1][0].description).toContain('Sin hándicap inscrito: Carla. Su neto puede salir mal.')
    expect(vistosDel(0)).toEqual([])
    expect(vistosDel(1)).toEqual(['p9'])
    expect(showErrorMock).not.toHaveBeenCalled()
    expect(replaceMock).toHaveBeenCalledWith('/organizador/test/jugadores?paso=en_juego')
  })

  it('tras el 409 el organizador cancela → no hay segundo POST', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [] }))
      .mockResolvedValueOnce(respuesta(409, { codigo: 'confirmar-sin-indice', sinIndice: [{ id: 'p9', nombre: 'Carla' }] }))
    confirmMock.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(posts()).toHaveLength(1)
    expect(pushMock).not.toHaveBeenCalled()
    expect(replaceMock).not.toHaveBeenCalled()
    expect(result.current.starting).toBe(false)
  })

  it('cancelar el modal → no hay POST', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [{ id: 'p2', nombre: 'Beto' }] }))
    confirmMock.mockResolvedValueOnce(false)
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(posts()).toHaveLength(0)
    expect(result.current.starting).toBe(false)
  })

  it('la lista cambia en cada intento → se rinde tras 3 confirmaciones, sin bucle infinito', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [] }))
    fetchMock.mockResolvedValue(respuesta(409, { codigo: 'confirmar-sin-indice', sinIndice: [{ id: 'p9', nombre: 'Carla' }] }))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(confirmMock).toHaveBeenCalledTimes(3)
    expect(posts()).toHaveLength(3)
    expect(showErrorMock).toHaveBeenCalledWith('No se pudo iniciar', expect.stringContaining('Recarga'))
  })

  it('el GET trae un motivo que el panel no ve → error, sin modal ni POST', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, { motivo: 'Jugadores sin grupo: Ana.', sinIndice: [] }))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(showErrorMock).toHaveBeenCalledWith('Aún no se puede iniciar', 'Jugadores sin grupo: Ana.')
    expect(confirmMock).not.toHaveBeenCalled()
    expect(posts()).toHaveLength(0)
  })

  it('un 409 de otro tipo (torneo ya en juego) se muestra como error, sin reintentar', async () => {
    fetchMock
      .mockResolvedValueOnce(respuesta(200, { motivo: null, sinIndice: [] }))
      .mockResolvedValueOnce(respuesta(409, { error: 'Otro inicio ganó' }))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(showErrorMock).toHaveBeenCalledWith('Error al iniciar', 'Otro inicio ganó')
  })

  it('sin conexión en el GET → error de conexión y starting vuelve a false', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useTournamentLifecycle(buildArgsSizes('stroke_play', [2])))
    await act(async () => { await result.current.handleStartTournament() })
    expect(showErrorMock).toHaveBeenCalledWith('Sin conexión', expect.any(String))
    expect(result.current.starting).toBe(false)
  })
})

describe('handleCancelTournament', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
    vi.stubGlobal('fetch', fetchMock)
    confirmMock.mockClear()
    pushMock.mockClear()
    showErrorMock.mockClear()
  })

  it('in progress, asks to type the tournament name and says what is lost', async () => {
    const args = buildArgs('stroke_play')
    const { result } = renderHook(() => useTournamentLifecycle({ ...args, tournamentStatus: 'in_progress' }))
    await act(async () => { await result.current.handleCancelTournament() })
    const opts = confirmMock.mock.calls[0][0] as ConfirmOptions
    expect(opts.confirmPhrase).toBe('Test')
    expect(opts.description).toContain('2 inscritos')
    expect(opts.description).toContain('Índice Golfers+')
    expect(fetchMock).toHaveBeenCalledWith('/api/game', expect.objectContaining({
      body: JSON.stringify({ action: 'cancel_tournament', tournament_id: 't1' }),
    }))
    expect(pushMock).toHaveBeenCalledWith('/dashboard')
  })

  it('uses the live status, not the one the page loaded with', async () => {
    const args = buildArgs('stroke_play')
    const { result } = renderHook(() =>
      useTournamentLifecycle({ ...args, tournament: { ...args.tournament, status: 'draft' }, tournamentStatus: 'in_progress' }),
    )
    await act(async () => { await result.current.handleCancelTournament() })
    expect((confirmMock.mock.calls[0][0] as ConfirmOptions).confirmPhrase).toBe('Test')
  })

  it('in draft, a plain confirmation without typing', async () => {
    const args = buildArgs('stroke_play')
    const { result } = renderHook(() => useTournamentLifecycle({ ...args, tournamentStatus: 'draft' }))
    await act(async () => { await result.current.handleCancelTournament() })
    expect((confirmMock.mock.calls[0][0] as ConfirmOptions).confirmPhrase).toBeUndefined()
  })

  it('offline, says so, stays on the page and lets it retry', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useTournamentLifecycle({ ...buildArgs('stroke_play'), tournamentStatus: 'in_progress' }))
    await act(async () => { await result.current.handleCancelTournament() })
    expect(showErrorMock).toHaveBeenCalledWith('Sin conexión', expect.any(String))
    expect(pushMock).not.toHaveBeenCalled()
    expect(result.current.deleting).toBe(false)
  })

  it.each([
    ['without connection', () => fetchMock.mockRejectedValueOnce(new Error('offline'))],
    ['with a 5xx', () => fetchMock.mockResolvedValueOnce({ ok: false, status: 504, json: async () => ({}) })],
  ])('a 404 after an attempt %s means that attempt already deleted it', async (_, failFirst) => {
    failFirst()
    const { result } = renderHook(() => useTournamentLifecycle({ ...buildArgs('stroke_play'), tournamentStatus: 'in_progress' }))
    await act(async () => { await result.current.handleCancelTournament() })
    expect(pushMock).not.toHaveBeenCalled()
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ error: 'Torneo no encontrado' }) })
    await act(async () => { await result.current.handleCancelTournament() })
    expect(pushMock).toHaveBeenCalledWith('/dashboard')
  })

  it('a 404 on the first attempt is an error: the route also answers 404 when its read fails', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ error: 'Torneo no encontrado' }) })
    const { result } = renderHook(() => useTournamentLifecycle({ ...buildArgs('stroke_play'), tournamentStatus: 'in_progress' }))
    await act(async () => { await result.current.handleCancelTournament() })
    expect(showErrorMock).toHaveBeenCalledWith('Error', 'Torneo no encontrado')
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('a refusal shows the server message, even without a readable body', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: 'Un torneo cerrado no se puede eliminar.' }) })
    const { result } = renderHook(() => useTournamentLifecycle({ ...buildArgs('stroke_play'), tournamentStatus: 'in_progress' }))
    await act(async () => { await result.current.handleCancelTournament() })
    expect(showErrorMock).toHaveBeenCalledWith('Error', 'Un torneo cerrado no se puede eliminar.')
    fetchMock.mockResolvedValueOnce({ ok: false, status: 502, json: async () => { throw new SyntaxError('html') } })
    await act(async () => { await result.current.handleCancelTournament() })
    expect(showErrorMock).toHaveBeenLastCalledWith('Error', 'No se pudo eliminar el torneo.')
    expect(pushMock).not.toHaveBeenCalled()
    expect(result.current.deleting).toBe(false)
  })

  it('cancelled, nothing is deleted', async () => {
    confirmMock.mockResolvedValueOnce(false)
    const args = buildArgs('stroke_play')
    const { result } = renderHook(() => useTournamentLifecycle({ ...args, tournamentStatus: 'in_progress' }))
    await act(async () => { await result.current.handleCancelTournament() })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('startedTournamentDeleteConfirm', () => {
  it('singular with one registered player', () => {
    expect(startedTournamentDeleteConfirm('Copa', 1).description).toContain('Se borran 1 inscrito,')
  })

  it('a blank name could never be typed: asks for "eliminar" instead', () => {
    expect(startedTournamentDeleteConfirm('  ', 3).confirmPhrase).toBe('eliminar')
  })
})
