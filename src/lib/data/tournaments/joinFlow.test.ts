import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  fetchJoinInfo, registerPlayerAndRound,
  buscarSlugPorCodigo, normalizarCodigoTorneo, esVisiblePublicamente,
} from './joinFlow'

const captureError = vi.fn()
// Torneo suelto (no de un evento): la regla del comité la cubre enrollPlayer.test.
vi.mock('@/lib/data/torneos-dos-formatos', () => ({ esParteDeUnEvento: async () => false }))
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
let accessError: Error | null = null
vi.mock('@/lib/data/tournaments/access', async (orig) => {
  const f = await import('@/lib/data/tournaments/__fixtures__/tournament-access')
  return {
    ...(await orig<object>()),
    getTournamentAccess: async (svc: unknown, t: { id: string; organizer_id?: string | null }, userId: string) => {
      if (accessError) throw accessError
      return userId === 'admin-1' ? f.accessByTournament({ t1: { 'admin-1': 'admin' } })(svc, t, userId) : f.ownerOnlyAccess(svc, t, userId)
    },
  }
})

/** La ficha visible (ni «borrador» ni null): falla el test si no la hay. */
function ficha<T>(r: T | 'borrador' | null): T {
  if (r === null || r === 'borrador') throw new Error('sin ficha: ' + String(r))
  return r
}

// Fabrica un SupabaseClient mockeado donde cada `.from(tabla)` devuelve un objeto
// con los metodos chaining que usan fetchJoinInfo y registerPlayerAndRound.
// `tableData` maps tabla → respuesta de .maybeSingle()/.single().
function makeMockClient(tableData: {
  tournaments?: { data: unknown; error?: { message: string; code?: string } | null }
  tournaments_maxplayers?: { data: unknown; error?: null }
  players_count?: number
  profiles?: { data: unknown; error?: null }
  players_select?: { data: unknown; error?: null }
  players_insert?: { data: unknown; error?: { message: string; code?: string } | null }
  rounds_insert?: { error?: { message: string } | null }
  rpc_result?: unknown
  rpc_error?: { message: string } | null
}): SupabaseClient {
  return {
    from: vi.fn((tabla: string) => {
      if (tabla === 'tournaments') {
        const r = tableData.tournaments
        // `.single()` sirve al fetch de max_players en registerPlayerAndRound;
        // `.maybeSingle()` al de fetchJoinInfo. Default sin cupo (max_players null).
        const maxp = tableData.tournaments_maxplayers ?? { data: { max_players: null }, error: null }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve(r ?? { data: null, error: null }),
              single: () => Promise.resolve(maxp),
            }),
          }),
        }
      }
      if (tabla === 'profiles') {
        const r = tableData.profiles ?? { data: null, error: null }
        return {
          select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve(r) }) }),
        }
      }
      if (tabla === 'players') {
        const sel = tableData.players_select ?? { data: null, error: null }
        const ins = tableData.players_insert ?? { data: null, error: null }
        const cnt = tableData.players_count ?? 0
        return {
          select: () => ({
            // `.eq().eq()` sirve a dos usos: `.maybeSingle()` (dup-check de
            // fetchJoinInfo) y `await` directo (count query del cupo). El objeto
            // es thenable y además expone maybeSingle.
            eq: () => ({
              eq: () => {
                const obj: Record<string, unknown> = {
                  maybeSingle: () => Promise.resolve(sel),
                  count: cnt,
                  error: null,
                }
                obj.then = (resolve: (v: unknown) => unknown) => resolve({ count: cnt, error: null })
                return obj
              },
            }),
          }),
          insert: () => ({ select: () => ({ single: () => Promise.resolve(ins) }) }),
        }
      }
      if (tabla === 'rounds') {
        const r = tableData.rounds_insert ?? { error: null }
        return {
          insert: () => Promise.resolve(r),
        }
      }
      throw new Error('unmocked table: ' + tabla)
    }),
    // Cupo + INSERT players + INSERT rounds viven en el RPC atómico `enroll_player`.
    rpc: vi.fn(() =>
      Promise.resolve({
        data: tableData.rpc_result ?? { ok: true, player_id: 'p1' },
        error: tableData.rpc_error ?? null,
      })
    ),
  } as unknown as SupabaseClient
}

describe('fetchJoinInfo — visibility rules (espejo de RLS, post-bypass)', () => {
  const open = { id: 't1', name: 'T', slug: 's', format: 'stroke_play', status: 'open', organizer_id: 'org', date_start: null, codigo: null, course_name: null, courses: null }
  const draft = { ...open, status: 'draft' }
  const inProgress = { ...open, status: 'in_progress' }

  it('devuelve null si tournament no existe', async () => {
    const c = makeMockClient({ tournaments: { data: null } })
    expect(await fetchJoinInfo(c, 's', 'guest')).toBeNull()
  })

  it('permite ver torneo open a un invitado (NO organizer)', async () => {
    const c = makeMockClient({ tournaments: { data: open } })
    const r = await fetchJoinInfo(c, 's', 'guest')
    expect(ficha(r).tournament.id).toBe('t1')
  })

  it('permite ver torneo in_progress, closed, published a invitado', async () => {
    for (const t of [inProgress, { ...open, status: 'closed' }, { ...open, status: 'published' }]) {
      const c = makeMockClient({ tournaments: { data: t } })
      const r = await fetchJoinInfo(c, 's', 'guest')
      expect(r).not.toBeNull()
    }
  })

  it('OCULTA draft a un usuario que NO es el organizer (C1 — espejo de RLS)', async () => {
    const c = makeMockClient({ tournaments: { data: draft } })
    // Solo dice «borrador» (LB-13), sin ningún dato del torneo.
    expect(await fetchJoinInfo(c, 's', 'guest')).toBe('borrador')
  })

  it('permite ver draft al organizer (preview de su propio torneo)', async () => {
    const c = makeMockClient({ tournaments: { data: draft } })
    const r = await fetchJoinInfo(c, 's', 'org')
    expect(ficha(r).tournament.status).toBe('draft')
    expect(ficha(r).esOrganizador).toBe(true)
  })

  it('un admin del torneo ve el draft y se marca como organizador; un invitado en open no', async () => {
    const r = await fetchJoinInfo(makeMockClient({ tournaments: { data: draft } }), 's', 'admin-1')
    expect(ficha(r).esOrganizador).toBe(true)
    const g = await fetchJoinInfo(makeMockClient({ tournaments: { data: open } }), 's', 'guest')
    expect(ficha(g).esOrganizador).toBe(false)
  })

  it('acceso ilegible: en open la ficha sale sin extras de organizador (reportado); en draft lanza', async () => {
    accessError = new Error('down')
    try {
      const r = await fetchJoinInfo(makeMockClient({ tournaments: { data: open } }), 's', 'org')
      expect(ficha(r).esOrganizador).toBe(false)
      expect(captureError).toHaveBeenCalledWith(accessError, expect.objectContaining({ level: 'warning' }))
      await expect(fetchJoinInfo(makeMockClient({ tournaments: { data: draft } }), 's', 'org')).rejects.toThrow('down')
    } finally {
      accessError = null
    }
  })

  it('marca alreadyRegistered si players devuelve un row', async () => {
    const c = makeMockClient({
      tournaments: { data: open },
      players_select: { data: { id: 'p1' }, error: null },
    })
    const r = await fetchJoinInfo(c, 's', 'guest')
    expect(ficha(r).alreadyRegistered).toBe(true)
  })

  // Cupo: la UI (/unirse) debe poder mostrar "torneo completo" ANTES de que el
  // jugador choque contra el 409 del RPC. fetchJoinInfo lo trae vía tournamentCapacity.
  it('reporta capacity.full cuando los inscritos alcanzan el cupo', async () => {
    const c = makeMockClient({
      tournaments: { data: open },
      tournaments_maxplayers: { data: { max_players: 2 }, error: null },
      players_count: 2,
    })
    const r = await fetchJoinInfo(c, 's', 'guest')
    expect(ficha(r).capacity).toEqual({ full: true, maxPlayers: 2, approved: 2 })
  })

  it('reporta capacity con lugar disponible (inscritos < cupo)', async () => {
    const c = makeMockClient({
      tournaments: { data: open },
      tournaments_maxplayers: { data: { max_players: 4 }, error: null },
      players_count: 2,
    })
    const r = await fetchJoinInfo(c, 's', 'guest')
    expect(ficha(r).capacity).toEqual({ full: false, maxPlayers: 4, approved: 2 })
  })

  it('sin tope (max_players null) nunca reporta full aunque haya muchos inscritos', async () => {
    const c = makeMockClient({
      tournaments: { data: open },
      tournaments_maxplayers: { data: { max_players: null }, error: null },
      players_count: 10,
    })
    const r = await fetchJoinInfo(c, 's', 'guest')
    expect(ficha(r).capacity.full).toBe(false)
  })
})

describe('registerPlayerAndRound — status gating + error mapping', () => {
  const base = { tournamentId: 't1', userId: 'u', courseHandicap: 12 }

  it('rechaza inscripcion en draft (I3 — defense in depth si POST se llama directo)', async () => {
    const c = makeMockClient({})
    const r = await registerPlayerAndRound(c, { ...base, torneo: { status: 'draft', date_start: null } })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('not_inscribible')
  })

  it('rechaza inscripcion en closed/in_progress (solo open admite auto-inscripcion)', async () => {
    const c = makeMockClient({})
    for (const status of ['in_progress', 'closed', 'published']) {
      const r = await registerPlayerAndRound(c, { ...base, torneo: { status, date_start: null } })
      expect(r.ok).toBe(false)
    }
  })

  it('rechaza un open con la fecha vencida (gate del servidor = mismo predicado que la UI)', async () => {
    const c = makeMockClient({})
    const r = await registerPlayerAndRound(c, { ...base, torneo: { status: 'open', date_start: '2020-01-10', date_end: '2020-01-10' } })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toBe('not_inscribible')
      expect(r.message).toBe('La fecha de este torneo ya pasó. Las inscripciones están cerradas.')
    }
  })

  it('inscribe OK si status=open y todo va bien', async () => {
    const c = makeMockClient({ rpc_result: { ok: true, player_id: 'p1' } })
    const r = await registerPlayerAndRound(c, { ...base, torneo: { status: 'open', date_start: null } })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.playerId).toBe('p1')
  })

  // El cupo + los INSERT (players/rounds) + el mapeo de violaciones viven ahora
  // en el RPC atómico `enroll_player` (SQL, verificado contra prod y cubierto por
  // el canario e2e #255). En JS sólo verificamos que registerPlayerAndRound
  // propague el resultado tipado del RPC sin alterarlo.
  it('propaga tournament_full del RPC (cupo lleno)', async () => {
    const c = makeMockClient({ rpc_result: { ok: false, reason: 'tournament_full', message: 'lleno' } })
    const r = await registerPlayerAndRound(c, { ...base, torneo: { status: 'open', date_start: null } })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('tournament_full')
  })

  it('propaga already_registered del RPC (duplicado)', async () => {
    const c = makeMockClient({ rpc_result: { ok: false, reason: 'already_registered', message: 'dup' } })
    const r = await registerPlayerAndRound(c, { ...base, torneo: { status: 'open', date_start: null } })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('already_registered')
  })

  it('propaga invalid_data del RPC (check / not-null violation)', async () => {
    const c = makeMockClient({ rpc_result: { ok: false, reason: 'invalid_data', message: 'faltan datos' } })
    const r = await registerPlayerAndRound(c, { ...base, torneo: { status: 'open', date_start: null } })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('invalid_data')
  })

  it('un error de postgres del RPC → reason unknown', async () => {
    const c = makeMockClient({ rpc_result: null, rpc_error: { message: 'deadlock detected' } })
    const r = await registerPlayerAndRound(c, { ...base, torneo: { status: 'open', date_start: null } })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('unknown')
  })
})

describe('buscarSlugPorCodigo — /torneo/unirme', () => {
  function cliente(resp: { data: unknown; error: unknown }) {
    const abortSignal = vi.fn(() => ({ maybeSingle: () => Promise.resolve(resp) }))
    const eq = vi.fn(() => ({ abortSignal }))
    return { c: { from: () => ({ select: () => ({ eq }) }) } as unknown as SupabaseClient, eq, abortSignal }
  }

  it('normaliza el código tipeado (espacios y minúsculas) antes de buscar', async () => {
    const { c, eq, abortSignal } = cliente({ data: { slug: 'copa' }, error: null })
    expect(await buscarSlugPorCodigo(c, ' abc 123 ')).toEqual({ ok: true, slug: 'copa' })
    expect(eq).toHaveBeenCalledWith('codigo', 'ABC123')
    // Con tope de tiempo: una señal colgada no deja el botón en "Buscando..." para siempre.
    expect(abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal))
    expect(normalizarCodigoTorneo('  ')).toBe('')
  })

  it('sin fila → no_existe', async () => {
    const { c } = cliente({ data: null, error: null })
    expect(await buscarSlugPorCodigo(c, 'ABC123')).toEqual({ ok: false, motivo: 'no_existe' })
  })

  it('error de la consulta (sin señal) → sin_conexion, NO "no existe"', async () => {
    const { c } = cliente({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    expect(await buscarSlugPorCodigo(c, 'ABC123')).toEqual({ ok: false, motivo: 'sin_conexion' })
  })
})

describe('esVisiblePublicamente', () => {
  it('borradores y cancelados no; abiertos, en juego y cerrados sí', () => {
    expect(['open', 'in_progress', 'closed', 'published'].every(esVisiblePublicamente)).toBe(true)
    expect(esVisiblePublicamente('draft')).toBe(false)
    expect(esVisiblePublicamente('cancelled')).toBe(false)
  })
})
