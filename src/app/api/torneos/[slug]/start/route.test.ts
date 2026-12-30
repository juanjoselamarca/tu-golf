// La ruta de inicio no marca el torneo 'in_progress' si una tarjeta no se armó.
// La materialización en sí se prueba en `startTournament.test.ts`.

import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockGetUser = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: mockGetUser } }),
}))

const statusUpdates: unknown[] = []
const tables: Record<string, { data: unknown; error: unknown }> = {}
/** Resultado del update condicional a in_progress (por defecto: lo ganó esta llamada). */
let updateResult: { data: unknown; error: unknown }
/** Estado del torneo al releerlo antes de deshacer (por defecto: sigue sin iniciar). */
let statusAlReleer: { data: unknown; error: unknown }
/** Filtros del update a in_progress (`ponerEnJuego`): el compare-and-set del hándicap de juego (revisión PR 2b, P1-b). */
const filtrosDelUpdate: unknown[][] = []
/** `rondas_libres.hcp_pct` de cada tarjeta enlazada al releer (por defecto 100: el del torneo del fixture). */
const hcpPctDeTarjeta = new Map<string, number | null>()
let errorAlLeerTarjetas: unknown = null
function builder(table: string) {
  const result = () => tables[table] ?? { data: [], error: null }
  const obj: Record<string, unknown> = {}
  let ids: string[] = []
  for (const m of ['select', 'eq', 'order']) obj[m] = () => obj
  obj.in = (_c: string, v: unknown) => { if (Array.isArray(v)) ids = v as string[]; return obj }
  obj.single = () => Promise.resolve(result())
  obj.maybeSingle = () => Promise.resolve(statusAlReleer)
  obj.update = (patch: unknown) => {
    statusUpdates.push({ table, patch })
    const chain: Record<string, unknown> = {}
    for (const m of ['eq', 'in', 'is']) chain[m] = (...a: unknown[]) => { filtrosDelUpdate.push([m, ...a]); return chain }
    chain.select = () => Promise.resolve(updateResult)
    return chain
  }
  const tarjetas = () => errorAlLeerTarjetas
    ? { data: null, error: errorAlLeerTarjetas }
    : { data: ids.map((id) => ({ id, hcp_pct: hcpPctDeTarjeta.has(id) ? hcpPctDeTarjeta.get(id) : 100 })), error: null }
  obj.then = (resolve: (v: unknown) => unknown) => Promise.resolve(table === 'rondas_libres' ? tarjetas() : result()).then(resolve)
  return obj
}
let accessError: Error | null = null
vi.mock('@/lib/data/tournaments/access', async (orig) => {
  const f = await import('@/lib/data/tournaments/__fixtures__/tournament-access')
  return {
    ...(await orig<object>()),
    getTournamentAccess: async (svc: unknown, t: { id: string; organizer_id?: string | null }, userId: string) => {
      if (accessError) throw accessError
      return userId === 'adm' ? f.accessByTournament({ t1: { adm: 'admin' } })(svc, t, userId) : f.ownerOnlyAccess(svc, t, userId)
    },
  }
})
let crucesDeLaLlave: unknown[] = []
vi.mock('@/lib/data/tournaments/llave', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/llave')>()),
  leerCrucesDeLaLlave: vi.fn(async () => crucesDeLaLlave),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({ from: builder }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
const mockRateLimit = vi.fn()
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: (...a: unknown[]) => mockRateLimit(...a), rateLimitHeaders: () => ({}) }))
/** Hoyos de la ronda 1 que arma el inicio (por defecto 18). */
let holeCountRonda1 = 18
vi.mock('@/lib/data/tournaments/rounds', () => ({
  // Ronda 1 = el torneo mismo: la fecha sale del `date_start` que le pasa la ruta (corrido o no).
  fetchRoundPlayConfig: async (_svc: unknown, t: { date_start: string | null }) => ({ courseId: 'c1', holeCount: holeCountRonda1, date: t.date_start ?? '2026-10-30' }),
}))

/** Tabla de SI del match (LB-22) y tees del torneo (LB-24): se prueban en su módulo; acá, el cableado. */
const mockFijarSi = vi.fn()
const mockTeesDelTorneo = vi.fn()
vi.mock('@/lib/data/tournaments/tabla-si-del-match', () => ({
  contextoTeesDelTorneo: (...a: unknown[]) => mockTeesDelTorneo(...a),
  // Cada tarjeta pasa por mockFijarSi con los tees YA leídos (P2-c); el límite de paralelismo se prueba en su módulo.
  fijarTablasDeSiDeLosMatches: async (svc: unknown, ids: string[], tees: unknown) =>
    (await Promise.all(ids.map((id) => mockFijarSi(svc, id, tees)))).every((r) => r !== 'error'),
}))

const mockEnsure = vi.fn()
const mockMaterialize = vi.fn()
const mockDeshacer = vi.fn()
/** Relectura final de grupos (antes de poner in_progress). Por defecto: todos armados. */
const mockRelectura = vi.fn()
vi.mock('@/lib/data/tournaments/startTournament', async (orig) => {
  const real = await orig<typeof import('@/lib/data/tournaments/startTournament')>()
  let lecturas = 0
  beforeEach(() => { lecturas = 0 })
  return {
  ...real,
  fetchStartGroups: async (...a: Parameters<typeof real.fetchStartGroups>) =>
    ++lecturas === 1 ? real.fetchStartGroups(...a) : mockRelectura(),
  ensureRound1Cards: (...a: unknown[]) => mockEnsure(...a),
  materializeGroupScorecard: (...a: unknown[]) => mockMaterialize(...a),
  deshacerGrupo: (...a: unknown[]) => mockDeshacer(...a),
  }
})

import { GET, POST } from './route'
import {
  ERROR_CAMBIO_DE_ESTADO,
  ERROR_COMITE_CAMBIO_AL_INICIAR,
  ERROR_ESTADO_DESCONOCIDO,
  ERROR_HANDICAP_CAMBIO_AL_INICIAR,
  ERROR_OTRO_INICIO,
  ERROR_TARJETA_CON_OTRO_HCP_PCT,
  ERROR_SIN_DESHACER,
} from '@/lib/data/tournaments/startTournament'
import { captureError as mockCaptureError } from '@/lib/error-tracking'
import type { NextRequest } from 'next/server'

const call = () => POST({} as NextRequest, { params: Promise.resolve({ slug: 'mi-torneo' }) })
const armado = (groupId: string) => ({ ok: true, groupId, rondaId: `rl-${groupId}`, jugadorRondaIds: [`j-${groupId}`] })
const statusPuesto = () => statusUpdates.some((u) => (u as { table: string }).table === 'tournaments')

beforeEach(() => {
  holeCountRonda1 = 18
  delete tables.course_holes
  statusUpdates.length = 0
  filtrosDelUpdate.length = 0
  hcpPctDeTarjeta.clear()
  errorAlLeerTarjetas = null
  updateResult = { data: [{ id: 't1' }], error: null }
  statusAlReleer = { data: { status: 'open', course_id: 'c1' }, error: null }
  mockRateLimit.mockReset().mockReturnValue({ allowed: true })
  mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
  accessError = null
  mockFijarSi.mockReset().mockResolvedValue('ok')
  mockTeesDelTorneo.mockReset().mockResolvedValue({ teesDelTorneo: null, courseTees: [], cartaPorTee: new Map() })
  mockEnsure.mockReset().mockResolvedValue(true)
  mockMaterialize.mockReset().mockImplementation(async (_svc: unknown, a: { group: { id: string } }) => armado(a.group.id))
  mockDeshacer.mockReset().mockResolvedValue(true)
  mockRelectura.mockReset().mockResolvedValue({
    groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl-g1', players: [{ id: 'a', player_id: 'p1', jugador_ronda_id: 'j' }] }],
    error: null,
  })
  tables.tournaments = {
    data: { id: 't1', slug: 'mi-torneo', organizer_id: 'org', status: 'open', format: 'stroke_play', total_rounds: 1, course_id: 'c1', courses: null, hcp_calc_mode: 'whs' },
    error: null,
  }
  tables.players = {
    data: [
      { id: 'p1', user_id: 'u1', player_name: null, handicap_at_registration: 10, status: 'approved', profiles: { name: 'Ana', indice: 10 } },
      { id: 'p2', user_id: 'u2', player_name: null, handicap_at_registration: 15, status: 'approved', profiles: { name: 'Beto', indice: 15 } },
    ],
    error: null,
  }
  tables.tournament_groups = {
    data: [
      { id: 'g1', name: 'Grupo 1', ronda_libre_id: null, tournament_group_players: [{ id: 'a', player_id: 'p1' }] },
      { id: 'g2', name: 'Grupo 2', ronda_libre_id: null, tournament_group_players: [{ id: 'b', player_id: 'p2' }] },
    ],
    error: null,
  }
})

describe('POST /api/torneos/[slug]/start', () => {
  it('LB-22: en match play fija la tabla de SI de cada tarjeta ANTES de poner el torneo en juego', async () => {
    tables.tournaments = { data: { ...(tables.tournaments as { data: object }).data, format: 'match_play', formato_juego: 'match_play' }, error: null }
    tables.tournament_groups = { data: [{ id: 'g1', name: 'Match 1', ronda_libre_id: null, tournament_group_players: [{ id: 'a', player_id: 'p1' }, { id: 'b', player_id: 'p2' }] }], error: null }
    statusAlReleer = { data: { status: 'open', course_id: 'c1', format: 'match_play', formato_juego: 'match_play' }, error: null }
    mockRelectura.mockResolvedValue({ groups: [{ id: 'g1', name: 'Match 1', ronda_libre_id: 'rl-g1', players: [{ id: 'a', player_id: 'p1', jugador_ronda_id: 'j1' }, { id: 'b', player_id: 'p2', jugador_ronda_id: 'j2' }] }], error: null })
    const res = await call()
    expect(res.status).toBe(200)
    expect(mockFijarSi.mock.calls.map((c) => c[1])).toEqual(['rl-g1'])
    expect(statusPuesto()).toBe(true)
  })

  it('LB-22: si no se puede fijar la tabla de SI → 500, deshace y el torneo NO se inicia', async () => {
    tables.tournaments = { data: { ...(tables.tournaments as { data: object }).data, format: 'match_play', formato_juego: 'match_play' }, error: null }
    tables.tournament_groups = { data: [{ id: 'g1', name: 'Match 1', ronda_libre_id: null, tournament_group_players: [{ id: 'a', player_id: 'p1' }, { id: 'b', player_id: 'p2' }] }], error: null }
    statusAlReleer = { data: { status: 'open', course_id: 'c1', format: 'match_play', formato_juego: 'match_play' }, error: null }
    mockRelectura.mockResolvedValue({ groups: [{ id: 'g1', name: 'Match 1', ronda_libre_id: 'rl-g1', players: [{ id: 'a', player_id: 'p1', jugador_ronda_id: 'j1' }, { id: 'b', player_id: 'p2', jugador_ronda_id: 'j2' }] }], error: null })
    mockFijarSi.mockResolvedValue('error')
    const res = await call()
    expect(res.status).toBe(500)
    expect(statusPuesto()).toBe(false)
    expect(mockDeshacer).toHaveBeenCalled()
  })

  it('fuera de match play no toca la tabla de SI; las tarjetas nacen con los tees del torneo (LB-24)', async () => {
    await call()
    expect(mockFijarSi).not.toHaveBeenCalled()
    expect(mockTeesDelTorneo).toHaveBeenCalledWith(expect.anything(), 'c1', undefined)
    expect((mockMaterialize.mock.calls[0][1] as { teesDelTorneo: unknown }).teesDelTorneo).toEqual({ teesDelTorneo: null, courseTees: [], cartaPorTee: new Map() })
  })

  it('LB-24: sin poder leer los tees de la cancha → 500 sin armar nada', async () => {
    mockTeesDelTorneo.mockRejectedValue(new Error('timeout'))
    const res = await call()
    expect(res.status).toBe(500)
    expect(mockMaterialize).not.toHaveBeenCalled()
  })

  it('todas las tarjetas armadas → in_progress', async () => {
    const res = await call()
    expect(res.status).toBe(200)
    expect(mockMaterialize).toHaveBeenCalledTimes(2)
    expect(statusPuesto()).toBe(true)
  })

  it('falla la tarjeta del grupo 2 → 500, deshace el grupo 1 ya armado y el torneo NO se inicia', async () => {
    mockMaterialize
      .mockResolvedValueOnce(armado('g1'))
      .mockResolvedValueOnce({ ok: false, error: 'No se pudo preparar la tarjeta del grupo "Grupo 2". Intenta iniciar de nuevo.' })
    const res = await call()
    expect(res.status).toBe(500)
    expect((await res.json()).error).toContain('Grupo 2')
    expect(statusPuesto()).toBe(false)
    expect(mockDeshacer).toHaveBeenCalledTimes(1)
    expect(mockDeshacer.mock.calls[0].slice(1)).toEqual(['g1', 'rl-g1', ['j-g1']])
  })

  it('si deshacer el grupo 1 falla → mensaje de soporte, no "intenta de nuevo"', async () => {
    mockMaterialize.mockResolvedValueOnce(armado('g1')).mockResolvedValueOnce({ ok: false, error: 'x' })
    mockDeshacer.mockResolvedValue(false)
    expect((await (await call()).json()).error).toBe(ERROR_SIN_DESHACER)
  })

  it('otro inicio ganó un grupo (conflicto) → 409 SIN deshacer lo propio (está completo; el otro lo saltó)', async () => {
    mockMaterialize.mockResolvedValueOnce(armado('g1')).mockResolvedValueOnce({ ok: false, conflicto: true, error: 'otra sesión' })
    const res = await call()
    expect(res.status).toBe(409)
    expect(mockDeshacer).not.toHaveBeenCalled()
    expect(statusPuesto()).toBe(false)
  })

  it('la relectura final encuentra un grupo sin tarjeta (otro inicio lo deshizo) → 409, NO deshace lo propio y NO inicia', async () => {
    mockRelectura.mockResolvedValue({
      groups: [{ id: 'g2', name: 'Grupo 2', ronda_libre_id: null, players: [{ id: 'b', player_id: 'p2' }] }],
      error: null,
    })
    const res = await call()
    expect(res.status).toBe(409)
    expect(mockDeshacer).not.toHaveBeenCalled()
    expect(statusPuesto()).toBe(false)
  })

  it('el organizador corrige un hándicap mientras se arman las tarjetas → 409, deshace lo armado y NO inicia', async () => {
    mockMaterialize.mockImplementation(async (_svc: unknown, a: { group: { id: string } }) => {
      // La corrección (Scoring → Resumen) escribe entre la lectura del inicio y la relectura final.
      tables.players = {
        data: (tables.players.data as Array<Record<string, unknown>>).map((p) => (p.id === 'p1' ? { ...p, handicap_at_registration: 12 } : p)),
        error: null,
      }
      return armado(a.group.id)
    })
    const res = await call()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(ERROR_HANDICAP_CAMBIO_AL_INICIAR)
    expect(mockDeshacer).toHaveBeenCalledTimes(2)
    expect(statusPuesto()).toBe(false)
  })

  // Una llamada por caso: el mock de fetchStartGroups cuenta lecturas por test (la 1ª es la real).
  it.each([
    ['el hándicap', { handicap_comite: 9 }],
    ['el anotador', { anotador_user_id: 'u2' }],
  ])('el comité cambia %s de un grupo mientras se arman las tarjetas → 409, deshace y NO inicia', async (_q, cambio) => {
    {
      mockRelectura.mockResolvedValue({
        groups: [
          { id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl-g1', players: [{ id: 'a', player_id: 'p1', jugador_ronda_id: 'j' }], ...cambio },
          { id: 'g2', name: 'Grupo 2', ronda_libre_id: 'rl-g2', players: [{ id: 'b', player_id: 'p2', jugador_ronda_id: 'j2' }] },
        ],
        error: null,
      })
      const res = await call()
      expect(res.status).toBe(409)
      expect((await res.json()).error).toBe(ERROR_COMITE_CAMBIO_AL_INICIAR)
      expect(mockDeshacer).toHaveBeenCalledTimes(2)
      expect(statusPuesto()).toBe(false)
    }
  })

  it('el hoyo de salida cambió mientras se arman las tarjetas → 409, deshace y NO inicia', async () => {
    // La relectura (maybeSingle) trae un scramble de 9 por el 10; el torneo se leyó como stroke play que sale por el 1.
    statusAlReleer = {
      data: { status: 'open', hoyo_inicio: 10, hole_count: 9, format: 'scramble', formato_juego: 'scramble' },
      error: null,
    }
    const res = await call()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(ERROR_COMITE_CAMBIO_AL_INICIAR)
    expect(mockDeshacer).toHaveBeenCalledTimes(2)
    expect(statusPuesto()).toBe(false)
  })

  // Revisión Fable (PR #934, P2-2): se compara el hoyo de salida EFECTIVO. Un 10 guardado en un torneo de 18 sale por
  // el 1 igual que antes: las tarjetas armadas siguen bien y el inicio no se frena.
  it('el hoyo_inicio crudo pasa a 10 pero el efectivo sigue en 1 (18 hoyos) → inicia', async () => {
    statusAlReleer = { data: { status: 'open', hoyo_inicio: 10, hole_count: 18, course_id: 'c1' }, error: null }
    const res = await call()
    expect(res.status).toBe(200)
    expect(statusPuesto()).toBe(true)
  })

  it('stroke play que sale por el 10 → 400 con el motivo, sin armar nada (por el 10 solo scramble/foursome de 9)', async () => {
    tables.tournaments = { data: { ...(tables.tournaments.data as object), hoyo_inicio: 10 }, error: null }
    const res = await call()
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/solo un torneo de 9 hoyos en scramble o foursome puede salir por el hoyo 10/)
    expect(mockMaterialize).not.toHaveBeenCalled()
  })

  // Revisión Fable (PR #934, P1): por el 10, la cancha tiene que tener la vuelta cargada; si no, el par, el SI y la
  // tarjeta caerían a los de la ida sin aviso.
  describe('Padre-Hijo por el 10: la cancha tiene que tener los hoyos 10-18', () => {
    const padreHijo = () => {
      holeCountRonda1 = 9
      tables.tournaments = {
        data: { ...(tables.tournaments.data as object), format: 'scramble', formato_juego: 'scramble', hole_count: 9, hoyo_inicio: 10 },
        error: null,
      }
    }
    const hoyos = (desde: number, hasta: number) => ({
      data: Array.from({ length: hasta - desde + 1 }, (_, i) => ({ numero: desde + i, par: 4, stroke_index: desde + i })) as Array<{
        numero: number; par: number | null; stroke_index: number | null
      }>,
      error: null,
    })

    it('cancha con solo la ida → 400 con los hoyos que faltan, sin armar nada', async () => {
      padreHijo()
      tables.course_holes = hoyos(1, 9)
      const res = await call()
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe(
        'El torneo sale por el hoyo 10 y juega del 10 al 18, pero la cancha no tiene ninguno con par y stroke index. Elige una cancha que tenga esos hoyos completos.',
      )
      expect(mockMaterialize).not.toHaveBeenCalled()
    })

    it('cancha a la que le falta un hoyo de la vuelta → 400 y dice cuál', async () => {
      padreHijo()
      tables.course_holes = { data: hoyos(1, 18).data.filter((h) => h.numero !== 14), error: null }
      const res = await call()
      expect(res.status).toBe(400)
      expect((await res.json()).error).toMatch(/en: 14\./)
    })

    // Revisión Fable (PR #934, P2-3): el número solo no basta; un hoyo sin par o sin SI cuenta como faltante.
    it('hoyo de la vuelta con la fila pero sin par o sin SI → 400 y lo nombra como faltante', async () => {
      padreHijo()
      tables.course_holes = {
        data: hoyos(1, 18).data.map((h) =>
          h.numero === 12 ? { ...h, par: null } : h.numero === 15 ? { ...h, stroke_index: null } : h),
        error: null,
      }
      const res = await call()
      expect(res.status).toBe(400)
      expect((await res.json()).error).toMatch(/en: 12, 15\./)
      expect(mockMaterialize).not.toHaveBeenCalled()
    })

    it('cancha con la vuelta completa: ese motivo no aparece (el GET muestra el siguiente, el tamaño de equipo)', async () => {
      padreHijo()
      tables.course_holes = hoyos(1, 18)
      const res = await GET({} as NextRequest, { params: Promise.resolve({ slug: 'mi-torneo' }) })
      expect((await res.json()).motivo).not.toMatch(/la cancha/)
    })

    it('no se pudo leer la cancha → 500, no se inicia a ciegas', async () => {
      padreHijo()
      tables.course_holes = { data: null, error: { message: 'timeout' } }
      const res = await call()
      expect(res.status).toBe(500)
      expect(mockMaterialize).not.toHaveBeenCalled()
    })

    // P2: el gate mira los hoyos de la ronda 1 que arma el inicio, no `tournaments.hole_count` crudo.
    it('el gate usa los hoyos de la ronda 1: si el inicio armaría 18, por el 10 frena aunque hole_count diga 9', async () => {
      padreHijo()
      holeCountRonda1 = 18
      tables.course_holes = hoyos(1, 18)
      const res = await call()
      expect(res.status).toBe(400)
      expect((await res.json()).error).toMatch(/solo un torneo de 9 hoyos en scramble o foursome puede salir por el hoyo 10/)
      expect(mockMaterialize).not.toHaveBeenCalled()
    })
  })

  it('excepción a mitad → deshace los grupos armados', async () => {
    mockMaterialize.mockResolvedValueOnce(armado('g1')).mockRejectedValueOnce(new Error('timeout'))
    expect((await call()).status).toBe(500)
    expect(mockDeshacer).toHaveBeenCalledTimes(1)
  })

  it('reintento: los grupos ya enlazados no se vuelven a armar', async () => {
    const g1 = (tables.tournament_groups.data as Array<{ ronda_libre_id: string | null; tournament_group_players: Array<{ jugador_ronda_id?: string }> }>)[0]
    g1.ronda_libre_id = 'rl-1'
    g1.tournament_group_players[0].jugador_ronda_id = 'j-1'
    await call()
    expect(mockMaterialize).toHaveBeenCalledTimes(1)
    expect(mockMaterialize.mock.calls[0][1]).toMatchObject({ group: { id: 'g2' } })
  })

  it('fallan las tarjetas de los jugadores → 500, no arma grupos ni inicia', async () => {
    mockEnsure.mockResolvedValue(false)
    const res = await call()
    expect(res.status).toBe(500)
    expect(mockMaterialize).not.toHaveBeenCalled()
    expect(statusPuesto()).toBe(false)
  })

  it('error al leer jugadores → 500, no "se necesita al menos 1 jugador"', async () => {
    tables.players = { data: null, error: { message: 'timeout' } }
    const res = await call()
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBe('No se pudo leer el torneo. Intenta de nuevo.')
  })

  it('jugador aprobado sin grupo → 400 antes de tocar nada', async () => {
    tables.tournament_groups = { data: [], error: null }
    const res = await call()
    expect(res.status).toBe(400)
    expect(mockEnsure).not.toHaveBeenCalled()
  })

  it('no organizador → 403', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'otro' } } })
    expect((await call()).status).toBe(403)
  })

  it('un admin del torneo inicia y las tarjetas quedan a nombre del dueño; el acceso caído es 503', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'adm' } } })
    expect((await call()).status).toBe(200)
    expect(mockMaterialize).toHaveBeenCalled()
    for (const [, a] of mockMaterialize.mock.calls) expect((a as { creatorId: string }).creatorId).toBe('org')
    mockMaterialize.mockClear()
    accessError = new Error('down')
    expect((await call()).status).toBe(503)
    expect(mockMaterialize).not.toHaveBeenCalled()
  })

  // ── Carrera entre dos inicios (Fable sobre #587) ──────────────────────────

  it('otro inicio puso el torneo en juego mientras esta llamada armaba → falla un grupo y NO deshace (409)', async () => {
    mockMaterialize.mockResolvedValueOnce(armado('g1')).mockResolvedValueOnce({ ok: false, error: 'x' })
    statusAlReleer = { data: { status: 'in_progress' }, error: null }
    const res = await call()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(ERROR_OTRO_INICIO)
    expect(mockDeshacer).not.toHaveBeenCalled()
  })

  it('no se puede releer el estado antes de deshacer → NO deshace (podría estar en juego) y deja reintentar', async () => {
    mockMaterialize.mockResolvedValueOnce(armado('g1')).mockResolvedValueOnce({ ok: false, error: 'x' })
    statusAlReleer = { data: null, error: { message: 'timeout' } }
    const res = await call()
    expect(res.status).toBe(500)
    // Nada quedó a medias (lo armado está completo): no se le dice "no reintentes, escribe a soporte".
    expect((await res.json()).error).toBe(ERROR_ESTADO_DESCONOCIDO)
    expect(mockDeshacer).not.toHaveBeenCalled()
  })

  it('…salvo que el grupo que falló sí quedó a medias: ahí se mantiene el aviso de soporte', async () => {
    mockMaterialize.mockResolvedValueOnce(armado('g1')).mockResolvedValueOnce({ ok: false, error: ERROR_SIN_DESHACER, sinDeshacer: true })
    statusAlReleer = { data: null, error: { message: 'timeout' } }
    expect((await (await call()).json()).error).toBe(ERROR_SIN_DESHACER)
  })

  it('el torneo se canceló mientras se iniciaba → 409 "cambió de estado", sin deshacer', async () => {
    mockMaterialize.mockResolvedValueOnce(armado('g1')).mockResolvedValueOnce({ ok: false, error: 'x' })
    statusAlReleer = { data: { status: 'cancelled', course_id: 'c1' }, error: null }
    const res = await call()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(ERROR_CAMBIO_DE_ESTADO)
    expect(mockDeshacer).not.toHaveBeenCalled()
  })

  it('el update a in_progress no toca filas (otro inicio ganó) → 409 SIN deshacer', async () => {
    updateResult = { data: [], error: null }
    // Al releer, el otro inicio ya lo puso en juego (con el torneo sin iniciar, el 0 es el % cambiado: ver P1-b abajo).
    statusAlReleer = { data: { status: 'in_progress', course_id: 'c1' }, error: null }
    const res = await call()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(ERROR_OTRO_INICIO)
    expect(mockDeshacer).not.toHaveBeenCalled()
  })

  // Revisión Fable PR 2b, P1-b: entre la relectura y el update, «Editar torneo» cambia el % (el torneo sigue sin
  // iniciar). El update lleva el % y la modalidad con que se armaron las tarjetas: 0 filas → 409, se deshace, no inicia.
  describe('hándicap de juego en el compare-and-set de ponerEnJuego', () => {
    const neto85 = () => {
      tables.tournaments = { ...tables.tournaments, data: { ...(tables.tournaments.data as object), hcp_pct: 85, modo_juego: 'neto' } }
      statusAlReleer = { data: { status: 'open', course_id: 'c1', hcp_pct: 85, modo_juego: 'neto' }, error: null }
      hcpPctDeTarjeta.set('rl-g1', 85)
    }

    it('el update filtra por el % y la modalidad leídos (eq) y el torneo queda en juego', async () => {
      neto85()
      const res = await call()
      expect(res.status).toBe(200)
      expect(filtrosDelUpdate).toContainEqual(['eq', 'hcp_pct', 85])
      expect(filtrosDelUpdate).toContainEqual(['eq', 'modo_juego', 'neto'])
    })

    it('sin % ni modalidad guardados: filtra con .is null (eq null no matchea nada)', async () => {
      const res = await call()
      expect(res.status).toBe(200)
      expect(filtrosDelUpdate).toContainEqual(['is', 'hcp_pct', null])
      expect(filtrosDelUpdate).toContainEqual(['is', 'modo_juego', null])
    })

    it('0 filas con el torneo aún sin iniciar (le cambiaron el % tras la relectura) → 409 del comité, deshace y no inicia', async () => {
      neto85()
      updateResult = { data: [], error: null }
      const res = await call()
      expect(res.status).toBe(409)
      expect((await res.json()).error).toBe(ERROR_COMITE_CAMBIO_AL_INICIAR)
      expect(mockDeshacer).toHaveBeenCalledTimes(2)
    })
  })

  // Revisión Fable PR 2b, P1-a: un inicio anterior falló a medias y dejó el grupo 1 con su tarjeta armada al 100 %; el
  // torneo siguió en borrador y el % pasó a 85. Al reintentar, el grupo 1 se salta (ya enlazado): sin comparar su
  // tarjeta, el torneo quedaba con dos netos (leaderboard con el % de la tarjeta; scorer y GWI con el del torneo).
  describe('tarjetas de un inicio abortado con otro % (P1-a)', () => {
    const escenario = () => {
      tables.tournaments = { ...tables.tournaments, data: { ...(tables.tournaments.data as object), status: 'draft', hcp_pct: 85, modo_juego: 'neto' } }
      statusAlReleer = { data: { status: 'draft', course_id: 'c1', hcp_pct: 85, modo_juego: 'neto' }, error: null }
      tables.tournament_groups = {
        data: [
          { id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl-viejo', tournament_group_players: [{ id: 'a', player_id: 'p1', jugador_ronda_id: 'j' }] },
          { id: 'g2', name: 'Grupo 2', ronda_libre_id: null, tournament_group_players: [{ id: 'b', player_id: 'p2' }] },
        ],
        error: null,
      }
      mockRelectura.mockResolvedValue({
        groups: [
          { id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl-viejo', players: [{ id: 'a', player_id: 'p1', jugador_ronda_id: 'j' }] },
          { id: 'g2', name: 'Grupo 2', ronda_libre_id: 'rl-g2', players: [{ id: 'b', player_id: 'p2', jugador_ronda_id: 'j2' }] },
        ],
        error: null,
      })
      hcpPctDeTarjeta.set('rl-g2', 85)
    }

    it('la tarjeta saltada quedó al 100 y el torneo rige 85 → 409 a soporte (sin «reintenta»), reportado, deshace lo de ESTA llamada y no inicia', async () => {
      escenario()
      hcpPctDeTarjeta.set('rl-viejo', 100)
      const res = await call()
      expect(res.status).toBe(409)
      const { error } = await res.json()
      expect(error).toBe(ERROR_TARJETA_CON_OTRO_HCP_PCT)
      expect(error).not.toMatch(/[Ii]ntenta/)
      expect(mockCaptureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'start-tournament.tarjeta-con-otro-hcp-pct' }))
      expect(mockMaterialize).toHaveBeenCalledTimes(1)
      expect(mockDeshacer).toHaveBeenCalledTimes(1)
      expect(statusPuesto()).toBe(false)
    })

    it('la tarjeta saltada tiene el mismo % → inicia normal', async () => {
      escenario()
      hcpPctDeTarjeta.set('rl-viejo', 85)
      const res = await call()
      expect(res.status).toBe(200)
      expect(statusPuesto()).toBe(true)
    })

    it('no se pueden leer las tarjetas → 500, deshace y no inicia (nunca a ciegas)', async () => {
      escenario()
      errorAlLeerTarjetas = { message: 'x' }
      const res = await call()
      expect(res.status).toBe(500)
      expect(statusPuesto()).toBe(false)
      expect(mockDeshacer).toHaveBeenCalledTimes(1)
    })
  })

  it('el update a in_progress no toca filas porque el torneo se canceló → 409 "cambió de estado", sin deshacer', async () => {
    updateResult = { data: [], error: null }
    statusAlReleer = { data: { status: 'cancelled', course_id: 'c1' }, error: null }
    const res = await call()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(ERROR_CAMBIO_DE_ESTADO)
    expect(mockDeshacer).not.toHaveBeenCalled()
    expect(statusPuesto()).toBe(true)
  })

  it('el update a in_progress falla y el torneo sigue sin iniciar → deshace lo armado (todo o nada)', async () => {
    updateResult = { data: null, error: { message: 'timeout' } }
    const res = await call()
    expect(res.status).toBe(500)
    expect(mockDeshacer).toHaveBeenCalledTimes(2)
  })

  // ── Rate limit ─────────────────────────────────────────────────────────────

  it('una validación que falla (jugador sin grupo) NO consume el cupo de intentos', async () => {
    tables.tournament_groups = { data: [], error: null }
    expect((await call()).status).toBe(400)
    expect(mockRateLimit).not.toHaveBeenCalled()
  })

  it('cupo holgado: 10 intentos en 10 minutos', async () => {
    await call()
    expect(mockRateLimit).toHaveBeenCalledWith('start-torneo:org', 10, 10 * 60 * 1000)
  })

  it('cupo agotado → 429 sin tocar nada', async () => {
    mockRateLimit.mockReturnValue({ allowed: false })
    expect((await call()).status).toBe(429)
    expect(mockEnsure).not.toHaveBeenCalled()
  })

  // ── Inscritos no aprobados dentro de un grupo ──────────────────────────────

  it('un inscrito pendiente dentro de un grupo no recibe tarjeta ni bloquea el inicio', async () => {
    ;(tables.players.data as Array<Record<string, unknown>>).push(
      { id: 'p3', user_id: 'u3', player_name: null, handicap_at_registration: 20, status: 'pending', profiles: { name: 'Caro', indice: 20 } },
    )
    ;(tables.tournament_groups.data as Array<{ tournament_group_players: Array<{ id: string; player_id: string }> }>)[0]
      .tournament_group_players.push({ id: 'c', player_id: 'p3' })
    // La relectura final también trae al pendiente fuera de la tarjeta: no la deja "incompleta".
    mockRelectura.mockResolvedValue({
      groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl-g1', players: [
        { id: 'a', player_id: 'p1', jugador_ronda_id: 'j' }, { id: 'c', player_id: 'p3', jugador_ronda_id: null },
      ] }],
      error: null,
    })
    const res = await call()
    expect(res.status).toBe(200)
    const g1 = mockMaterialize.mock.calls.find((c) => c[1].group.id === 'g1')![1]
    expect(g1.group.players.map((p: { player_id: string }) => p.player_id)).toEqual(['p1'])
    expect(g1.players.map((p: { id: string }) => p.id)).not.toContain('p3')
  })

  it('fecha vencida (postergado e iniciado en la cancha): se corre a hoy con su duración en el mismo update', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-11T16:00:00Z'))
    try {
      tables.tournaments = { data: { ...(tables.tournaments.data as object), date_start: '2026-06-05', date_end: '2026-06-06' }, error: null }
      const res = await call()
      expect(res.status).toBe(200)
      const patch = (statusUpdates.find((u) => (u as { table: string }).table === 'tournaments') as { patch: unknown }).patch
      expect(patch).toEqual({ status: 'in_progress', date_start: '2026-06-11', date_end: '2026-06-12' })
      // La tarjeta de cada grupo (rondas_libres.fecha) nace con la fecha corrida, no con la vieja.
      expect(mockMaterialize).toHaveBeenCalledTimes(2)
      for (const [, args] of mockMaterialize.mock.calls) expect((args as { ronda1: { date: string } }).ronda1.date).toBe('2026-06-11')
      expect((await res.json()).fechaMovidaA).toBe('2026-06-11')
    } finally {
      vi.useRealTimers()
    }
  })

  it('dentro del rango (sábado–domingo iniciado el domingo) no toca las fechas', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-11T16:00:00Z'))
    try {
      tables.tournaments = { data: { ...(tables.tournaments.data as object), date_start: '2026-06-10', date_end: '2026-06-11' }, error: null }
      const res = await call()
      const patch = (statusUpdates.find((u) => (u as { table: string }).table === 'tournaments') as { patch: unknown }).patch
      expect(patch).toEqual({ status: 'in_progress' })
      expect(mockMaterialize).toHaveBeenCalledTimes(2)
      for (const [, args] of mockMaterialize.mock.calls) expect((args as { ronda1: { date: string } }).ronda1.date).toBe('2026-06-10')
      expect((await res.json()).fechaMovidaA).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('con la fecha de hoy o futura no toca las fechas', async () => {
    tables.tournaments = { data: { ...(tables.tournaments.data as object), date_start: '2999-01-01', date_end: '2999-01-01' }, error: null }
    await call()
    const patch = (statusUpdates.find((u) => (u as { table: string }).table === 'tournaments') as { patch: unknown }).patch
    expect(patch).toEqual({ status: 'in_progress' })
  })

  it('torneo ya en juego → 409', async () => {
    ;(tables.tournaments.data as { status: string }).status = 'in_progress'
    expect((await call()).status).toBe(409)
  })
})

// ── Aviso de jugadores sin índice (plan 2026-11-16 §3) ─────────────────────────

const conBody = (body: unknown) =>
  POST({ json: async () => body } as unknown as NextRequest, { params: Promise.resolve({ slug: 'mi-torneo' }) })
const consultar = () => GET({} as NextRequest, { params: Promise.resolve({ slug: 'mi-torneo' }) })

/** Beto pasa a ser un invitado sin índice en ninguna parte, en un torneo neto (en gross no se exige). */
function betoSinIndice(formato = 'stroke_play', modo_juego = 'neto') {
  const cambio = { modo_juego, format: formato, formato_juego: formato }
  tables.tournaments = { ...tables.tournaments, data: { ...(tables.tournaments.data as object), ...cambio } }
  statusAlReleer = { data: { status: 'open', course_id: 'c1', ...cambio }, error: null }
  const ps = tables.players.data as Array<Record<string, unknown>>
  ps[1] = { id: 'p2', user_id: null, player_name: 'Beto', handicap_at_registration: null, status: 'approved', profiles: null }
  if (formato !== 'match_play') return
  tables.tournament_groups = { data: [{ id: 'g1', name: 'Match 1', ronda_libre_id: null, tournament_group_players: [{ id: 'a', player_id: 'p1' }, { id: 'b', player_id: 'p2' }] }], error: null }
  mockRelectura.mockResolvedValue({ groups: [{ id: 'g1', name: 'Match 1', ronda_libre_id: 'rl-g1', players: [{ id: 'a', player_id: 'p1', jugador_ronda_id: 'j1' }, { id: 'b', player_id: 'p2', jugador_ronda_id: 'j2' }] }], error: null })
}

describe('GET /api/torneos/[slug]/start', () => {
  it('devuelve motivo null y la lista de sin índice', async () => {
    betoSinIndice()
    const res = await consultar()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ motivo: null, sinIndice: [{ id: 'p2', nombre: 'Beto' }] })
  })

  it('todos con índice (inscrito o en el perfil) → lista vacía', async () => {
    const ps = tables.players.data as Array<Record<string, unknown>>
    ps[0] = { ...ps[0], handicap_at_registration: null } // perfil con índice 10: lo completa el inicio
    expect(await (await consultar()).json()).toEqual({ motivo: null, sinIndice: [] })
  })

  it('devuelve el motivo que bloquea (jugador sin grupo)', async () => {
    tables.tournament_groups = { data: [], error: null }
    const { motivo } = await (await consultar()).json()
    expect(motivo).toContain('Jugadores sin grupo')
  })

  it('un pendiente sin índice no aparece (no juega)', async () => {
    ;(tables.players.data as Array<Record<string, unknown>>).push(
      { id: 'p3', user_id: null, player_name: 'Caro', handicap_at_registration: null, status: 'pending', profiles: null },
    )
    expect((await (await consultar()).json()).sinIndice).toEqual([])
  })

  it('sin sesión → 401; no organizador → 403; solo lee y no gasta cupo', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } })
    expect((await consultar()).status).toBe(401)
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: 'otro' } } })
    expect((await consultar()).status).toBe(403)
    await consultar()
    expect(mockRateLimit).not.toHaveBeenCalled()
    expect(statusUpdates).toEqual([])
  })
})

describe('POST /api/torneos/[slug]/start — confirmación de sin índice', () => {
  it('hay sin índice y el panel no los vio (sin body, panel viejo) → 409 con la lista, sin gastar cupo ni escribir', async () => {
    betoSinIndice()
    const res = await call()
    expect(res.status).toBe(409)
    const data = await res.json()
    expect(data.codigo).toBe('confirmar-sin-indice')
    expect(data.sinIndice).toEqual([{ id: 'p2', nombre: 'Beto' }])
    expect(data.error).toContain('Sin índice: Beto.')
    // El panel viejo solo muestra `error`: tiene que decir cómo seguir.
    expect(data.error).toContain('Recarga la página para confirmar e iniciar.')
    expect(mockRateLimit).not.toHaveBeenCalled()
    expect(mockEnsure).not.toHaveBeenCalled()
    expect(mockMaterialize).not.toHaveBeenCalled()
    expect(statusUpdates).toEqual([])
  })

  it('la lista vista no cubre a todos (alguien quedó sin índice después del GET) → 409', async () => {
    betoSinIndice()
    ;(tables.players.data as Array<Record<string, unknown>>)[0] = {
      id: 'p1', user_id: null, player_name: 'Ana', handicap_at_registration: null, status: 'approved', profiles: null,
    }
    const res = await conBody({ sinIndiceVistos: ['p2'] })
    expect(res.status).toBe(409)
    expect((await res.json()).sinIndice.map((j: { id: string }) => j.id)).toEqual(['p1', 'p2'])
    expect(mockRateLimit).not.toHaveBeenCalled()
    expect(statusUpdates).toEqual([])
  })

  it('la lista vista cubre a todos → inicia igual (sin índice nunca bloquea)', async () => {
    betoSinIndice()
    const res = await conBody({ sinIndiceVistos: ['p2'] })
    expect(res.status).toBe(200)
    expect(statusPuesto()).toBe(true)
    expect(mockRateLimit).toHaveBeenCalledTimes(1)
  })

  // Una llamada por test: el mock de grupos solo lee de verdad la primera vez.
  it('body con basura (no es lista) → se trata como "no vio a nadie" → 409', async () => {
    betoSinIndice()
    expect((await conBody({ sinIndiceVistos: 'p2' })).status).toBe(409)
  })

  it('body con ids que no son texto → 409', async () => {
    betoSinIndice()
    expect((await conBody({ sinIndiceVistos: [2] })).status).toBe(409)
  })

  it('sin nadie sin índice, el POST sin body inicia como siempre', async () => {
    expect((await call()).status).toBe(200)
  })

  it('match play neto: no se confirma, no se inicia; dice de quién falta y no escribe nada', async () => {
    betoSinIndice('match_play')
    const res = await conBody({ sinIndiceVistos: ['p2'] })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('Falta el índice de Beto')
    expect(mockMaterialize).not.toHaveBeenCalled()
    expect(statusUpdates).toEqual([])
  })

  it('match play gross: inicia sin pedir nada', async () => {
    betoSinIndice('match_play', 'gross')
    expect((await call()).status).toBe(200)
  })

  it('el motivo que bloquea gana al aviso: 400, no 409', async () => {
    betoSinIndice()
    tables.tournament_groups = { data: [], error: null }
    expect((await call()).status).toBe(400)
  })

  // Byes (plan de llaves, PR 4b): quien pasa la ronda 1 con bye no tiene grupo, pero SÍ su tarjeta individual (rounds)
  // de la ronda 1 del torneo: sigue compitiendo en esa misma ronda del torneo (la ronda 2 de la llave es round_number
  // 1), el scorer la pide igual (`asegurar_tarjeta_vigente`) y en un torneo de tarjetas de grupo queda vacía para todos.
  it('con llave: el que pasa con bye no sale en un grupo, pero su tarjeta de la ronda 1 se asegura como la de todos', async () => {
    const { armarLlave, filasDeLaLlave } = await import('@/golf/torneo/llave')
    crucesDeLaLlave = filasDeLaLlave(armarLlave(['p1', 'p2', 'p3'])).map((c, i) => ({
      ...c, id: 'm' + i, groupId: c.ronda === 1 && c.a && c.b ? 'g1' : null,
    }))
    tables.tournaments = { data: { ...(tables.tournaments as { data: object }).data, format: 'match_play', formato_juego: 'match_play', bracket_mode: 'single_elimination' }, error: null }
    tables.players = { data: [...(tables.players as { data: object[] }).data, { id: 'p3', user_id: 'u3', player_name: null, handicap_at_registration: 20, status: 'approved', profiles: { name: 'Caro', indice: 20 } }], error: null }
    tables.tournament_groups = { data: [{ id: 'g1', name: 'Match 1', ronda_libre_id: null, tournament_group_players: [{ id: 'a', player_id: 'p2' }, { id: 'b', player_id: 'p3' }] }], error: null }
    statusAlReleer = { data: { status: 'open', course_id: 'c1', format: 'match_play', formato_juego: 'match_play' }, error: null }
    mockRelectura.mockResolvedValue({ groups: [{ id: 'g1', name: 'Match 1', ronda_libre_id: 'rl-g1', players: [{ id: 'a', player_id: 'p2', jugador_ronda_id: 'j2' }, { id: 'b', player_id: 'p3', jugador_ronda_id: 'j3' }] }], error: null })
    const res = await call()
    expect(res.status).toBe(200)
    expect(mockMaterialize).toHaveBeenCalledTimes(1)
    const { leerCrucesDeLaLlave } = await import('@/lib/data/tournaments/llave')
    expect(leerCrucesDeLaLlave).toHaveBeenCalled()
    expect((mockEnsure.mock.calls[0][2] as Array<{ id: string }>).map((p) => p.id).sort()).toEqual(['p1', 'p2', 'p3'])
    crucesDeLaLlave = []
  })
})
