// Reproduce el bug P0 (inbox 652707d2): un torneo de 2 rondas en canchas
// distintas fallaba con "rounds: Could not find the 'course_id' column of
// 'rounds'". Acá se fija que la configuración por ronda va a
// `tournament_rounds`, nunca a `rounds` (tarjetas por jugador), y que un fallo
// en cualquier hijo compensa borrando el torneo.

import { describe, it, expect, vi } from 'vitest'

const captureError = vi.fn(async (..._a: unknown[]) => {})
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
// «FedeGolf manda» (LB-21): 'cancha-manual' es una ficha archivada que redirige a 'cancha-varones'.
vi.mock('@/lib/data/courses', () => ({
  fichaVigenteParaGuardar: vi.fn(async (_s: unknown, id: string | null) => (id === 'cancha-manual' ? { id: 'cancha-varones' } : null)),
}))

import {
  CREATING_STALE_MS,
  creatingIsStale,
  findRecoverableTournament,
  lockAndPublish,
  PublishError,
  publishTournamentFromConfig,
  type DraftForPublish,
} from './publishDraft'
import type { TournamentConfig } from '@/lib/draft/types'
import { MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES, MENSAJE_LLAVE_NO_DISPONIBLE_AL_PUBLICAR } from '@/golf/tournament-config-validator'

interface Insert { table: string; rows: unknown }
interface Update { table: string; patch: Record<string, unknown>; filters: Array<[string, unknown]> }

/**
 * Cliente falso: registra inserts/updates por tabla y permite hacer fallar una.
 * Emula el shape encadenable de supabase-js (`insert().select().single()`,
 * `update().eq().eq().select()`, `select().eq().maybeSingle()`).
 */
function fakeService(opts: {
  failOn?: string
  failDelete?: boolean
  /** Código Postgres del fallo del insert de `tournaments`. */
  tournamentsErrorCode?: string
  /** Mensaje del fallo del insert de `tournaments` (por defecto `boom tournaments`). */
  tournamentsErrorMessage?: string
  /** Fila que devuelve `tournaments.select().eq('id').maybeSingle()`. */
  existingTournament?: { id: string; slug: string; organizer_id?: string; created_at?: string } | null
  /** Filas afectadas por el UPDATE del lock (0 = lo ganó otro). */
  lockRows?: number
  /** Rows of `tournament_draft_collaborators` for the draft. */
  collaborators?: Array<{ user_id: string; added_by: string | null }>
  /** Error code of the `tournament_members` upsert. */
  membersErrorCode?: string
  /** Error code of the `tournament_members` upsert, per user_id. */
  memberErrorCodes?: Record<string, string>
} = {}) {
  const upserts: Array<{ table: string; rows: unknown; options: unknown }> = []
  const inserts: Insert[] = []
  const updates: Update[] = []
  const deletes: string[] = []
  const client = {
    from(table: string) {
      return {
        insert(rows: unknown) {
          inserts.push({ table, rows })
          const result = opts.failOn === table
            ? { data: null, error: { message: table === 'tournaments' && opts.tournamentsErrorMessage ? opts.tournamentsErrorMessage : `boom ${table}`, code: table === 'tournaments' ? opts.tournamentsErrorCode ?? null : null } }
            : { data: table === 'tournaments' ? { id: (rows as { id?: string }).id ?? 'tour-1', slug: 'mi-torneo-x' } : null, error: null }
          const p = Promise.resolve(result)
          return Object.assign(p, {
            select: () => ({ single: () => Promise.resolve(result) }),
          })
        },
        update(patch: Record<string, unknown>) {
          const u: Update = { table, patch, filters: [] }
          updates.push(u)
          const rows = table === 'tournament_drafts' && patch.status === 'creating'
            ? Array.from({ length: opts.lockRows ?? 1 }, () => ({ id: 'd1' }))
            : [{ id: 'x' }]
          const chain = {
            eq: (col: string, val: unknown) => { u.filters.push([col, val]); return chain },
            is: (col: string, val: unknown) => { u.filters.push([col, val]); return chain },
            select: () => Promise.resolve({ data: rows, error: null }),
            then: (resolve: (r: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
          }
          return chain
        },
        select() {
          const list = opts.failOn === table
            ? { data: null, error: { message: `boom ${table}`, code: null } }
            : { data: table === 'tournament_draft_collaborators' ? opts.collaborators ?? [] : [], error: null }
          return {
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: opts.existingTournament ?? null, error: null }),
              then: (resolve: (r: unknown) => unknown) => Promise.resolve(list).then(resolve),
            }),
          }
        },
        upsert(rows: unknown, options: unknown) {
          upserts.push({ table, rows, options })
          const code = opts.memberErrorCodes?.[(rows as { user_id: string }).user_id] ?? opts.membersErrorCode
          return Promise.resolve({ error: code ? { message: `boom ${table}`, code } : null })
        },
        delete() {
          return {
            eq: (_col: string, id: string) => {
              deletes.push(id)
              return Promise.resolve({ error: opts.failDelete ? { message: 'no delete' } : null })
            },
          }
        },
      }
    },
  }
  return { client: client as unknown as Parameters<typeof publishTournamentFromConfig>[0], inserts, updates, deletes, upserts }
}

function config(over: Partial<TournamentConfig> = {}): TournamentConfig {
  return {
    schema_version: 1,
    name: 'Copa Dos Canchas',
    date_start: '2026-10-10',
    cover_image_url: null,
    format: 'stroke_play',
    modo: 'neto',
    use_handicap: true,
    categories: [
      { id: 'c1', name: 'Damas', handicap_min: 0, handicap_max: 36, gender: 'female', default_tee_color: 'rojo' },
    ],
    rounds: [
      { round_number: 1, date: '2026-10-10', course_id: 'cancha-A', hole_count: 18, tee_assignment_mode: 'per_category' },
      { round_number: 2, date: '2026-10-11', course_id: 'cancha-B', hole_count: 18, tee_assignment_mode: 'per_category' },
    ],
    registration: { mode: 'open_with_code' },
    prizes: [],
    is_practice: false,
    pending_confirmations: [],
    ...over,
  }
}

const META = { organizerId: 'org-1', slug: 'mi-torneo-x', code: 'ABC234' }

describe('publishTournamentFromConfig — borrador con la ficha manual archivada (LB-21)', () => {
  it('publica cada ronda sobre la ficha vigente', async () => {
    const { client, inserts } = fakeService()
    await publishTournamentFromConfig(client, config({
      rounds: [
        { round_number: 1, date: '2026-12-10', course_id: 'cancha-manual', hole_count: 9, tee_assignment_mode: 'per_player' },
        { round_number: 2, date: '2026-12-10', course_id: 'cancha-manual', hole_count: 9, tee_assignment_mode: 'per_player' },
      ],
    }), META)
    expect((inserts.find((i) => i.table === 'tournaments')!.rows as Record<string, unknown>).course_id).toBe('cancha-varones')
    const extra = inserts.find((i) => i.table === 'tournament_rounds')!.rows as Array<Record<string, unknown>>
    expect(extra.map((r) => r.course_id)).toEqual(['cancha-varones'])
  })
})

describe('publishTournamentFromConfig — torneo de 2 rondas en canchas distintas', () => {
  it('crea el torneo y persiste la ronda 2 en tournament_rounds con SU cancha (no en rounds)', async () => {
    const { client, inserts } = fakeService()
    const out = await publishTournamentFromConfig(client, config(), META)

    expect(out).toEqual({ tournamentId: 'tour-1', slug: 'mi-torneo-x' })
    expect(inserts.map((i) => i.table)).toEqual(['tournaments', 'categories', 'tournament_rounds'])
    expect(inserts.some((i) => i.table === 'rounds')).toBe(false)

    const tour = inserts[0].rows as Record<string, unknown>
    expect(tour.course_id).toBe('cancha-A')
    expect(tour.total_rounds).toBe(2)
    expect(tour.date_start).toBe('2026-10-10')
    expect(tour.date_end).toBe('2026-10-11')

    const rondas = inserts[2].rows as Array<Record<string, unknown>>
    expect(rondas).toHaveLength(1)
    expect(rondas[0]).toMatchObject({
      tournament_id: 'tour-1',
      round_number: 2,
      course_id: 'cancha-B',
      date: '2026-10-11',
      hole_count: 18,
    })
  })

  it('las categorías llegan con gender y default_tee_color (antes se descartaban)', async () => {
    const { client, inserts } = fakeService()
    await publishTournamentFromConfig(client, config(), META)
    const cats = inserts.find((i) => i.table === 'categories')!.rows as Array<Record<string, unknown>>
    expect(cats[0]).toMatchObject({ name: 'Damas', gender: 'F', default_tee_color: 'rojo' })
  })

  it('torneo de una ronda: no toca tournament_rounds', async () => {
    const { client, inserts } = fakeService()
    const c = config({ rounds: [config().rounds[0]] })
    await publishTournamentFromConfig(client, c, META)
    expect(inserts.map((i) => i.table)).toEqual(['tournaments', 'categories'])
  })

  it('si falla tournament_rounds, borra el torneo (compensación) y propaga el paso', async () => {
    const { client, deletes } = fakeService({ failOn: 'tournament_rounds' })
    await expect(publishTournamentFromConfig(client, config(), META)).rejects.toThrow(/tournament_rounds: boom/)
    expect(deletes).toEqual(['tour-1'])
  })

  it('si falla categories, compensa igual', async () => {
    const { client, deletes } = fakeService({ failOn: 'categories' })
    await expect(publishTournamentFromConfig(client, config(), META)).rejects.toThrow(/categories: boom/)
    expect(deletes).toEqual(['tour-1'])
  })

  it('con tournamentId pre-generado, el insert lo usa como id (reintento idempotente)', async () => {
    const { client, inserts } = fakeService()
    await publishTournamentFromConfig(client, config(), { ...META, tournamentId: 'pre-generado' })
    expect((inserts[0].rows as Record<string, unknown>).id).toBe('pre-generado')
    // Sin él, la base genera el id.
    const { client: c2, inserts: i2 } = fakeService()
    await publishTournamentFromConfig(c2, config(), META)
    expect((i2[0].rows as Record<string, unknown>).id).toBeUndefined()
  })

  it('«Propios» con la base sin stableford_points: el organizador lee por qué, no el error crudo de PostgREST', async () => {
    const { client } = fakeService({
      failOn: 'tournaments', tournamentsErrorCode: 'PGRST204',
      tournamentsErrorMessage: "Could not find the 'stableford_points' column of 'tournaments' in the schema cache",
    })
    const err = await publishTournamentFromConfig(client, config(), META).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(PublishError)
    expect((err as Error).message).toBe(MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES)
  })

  it('llave con la base sin bracket_mode: el organizador lee por qué (no se publica uno contra uno)', async () => {
    const { client } = fakeService({
      failOn: 'tournaments', tournamentsErrorCode: 'PGRST204',
      tournamentsErrorMessage: "Could not find the 'bracket_mode' column of 'tournaments' in the schema cache",
    })
    const err = await publishTournamentFromConfig(client, config(), META).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(PublishError)
    expect((err as Error).message).toBe(MENSAJE_LLAVE_NO_DISPONIBLE_AL_PUBLICAR)
  })

  it('si falla el insert de tournaments no hay nada que compensar', async () => {
    const { client, deletes } = fakeService({ failOn: 'tournaments' })
    await expect(publishTournamentFromConfig(client, config(), META)).rejects.toThrow(/boom tournaments/)
    expect(deletes).toEqual([])
  })
})

// ── Publicación idempotente con lock (re-review #421: CR-1 + I3) ──────────

const NOW = new Date('2026-09-25T15:00:00Z')
function draft(over: Partial<DraftForPublish> = {}): DraftForPublish {
  return { id: 'd1', owner_id: 'org-1', status: 'draft', tournament_id: null, pending_tournament_id: null, updated_at: NOW.toISOString(), ...over }
}
const lockDe = (updates: Update[]) => updates.find((u) => u.table === 'tournament_drafts' && u.patch.status === 'creating')
const cierreDe = (updates: Update[]) => updates.find((u) => u.table === 'tournament_drafts' && u.patch.status === 'created')

describe('lockAndPublish — el id se reserva en pending_tournament_id, nunca en tournament_id (FK) antes del insert', () => {
  it('draft → lock CAS sobre el status leído → insert con el id reservado → created con tournament_id', async () => {
    const { client, inserts, updates } = fakeService()
    const out = await lockAndPublish(client, draft(), config(), 'org-1', { now: NOW, tournamentId: 'reservado' })
    expect(out).toEqual({ kind: 'ok', tournamentId: 'reservado', slug: 'mi-torneo-x', recovered: false })

    const lock = lockDe(updates)!
    expect(lock.patch).toEqual({ status: 'creating', pending_tournament_id: 'reservado' })
    expect(lock.patch).not.toHaveProperty('tournament_id') // la FK no se toca antes del insert
    // compare-and-set: mismo status Y misma reserva (null en un draft limpio)
    expect(lock.filters).toEqual([['id', 'd1'], ['status', 'draft'], ['pending_tournament_id', null]])

    expect((inserts[0].rows as { id: string }).id).toBe('reservado')
    expect(cierreDe(updates)!.patch).toEqual({ status: 'created', tournament_id: 'reservado', pending_tournament_id: null })
  })

  it('el lock lo ganó otro (0 filas) → lock_lost, sin insertar nada', async () => {
    const { client, inserts } = fakeService({ lockRows: 0 })
    expect(await lockAndPublish(client, draft(), config(), 'org-1', { now: NOW })).toEqual({ kind: 'lock_lost' })
    expect(inserts).toEqual([])
  })

  it("'creating' reciente → in_progress (otro intento en curso), no se toca", async () => {
    const { client, inserts, updates } = fakeService()
    const reciente = draft({ status: 'creating', pending_tournament_id: 'x', updated_at: new Date(NOW.getTime() - 5_000).toISOString() })
    expect(await lockAndPublish(client, reciente, config(), 'org-1', { now: NOW })).toEqual({ kind: 'in_progress' })
    expect(inserts).toEqual([])
    expect(updates).toEqual([])
  })

  it("'creating' viejo → se retoma con el MISMO id reservado", async () => {
    const { client, inserts, updates } = fakeService()
    const viejo = draft({ status: 'creating', pending_tournament_id: 'reservado', updated_at: new Date(NOW.getTime() - CREATING_STALE_MS - 1).toISOString() })
    const out = await lockAndPublish(client, viejo, config(), 'org-1', { now: NOW })
    expect(out.kind).toBe('ok')
    expect((inserts[0].rows as { id: string }).id).toBe('reservado')
    // El lock exige la MISMA reserva que se leyó: si otro intento reservó
    // otro id en el medio, este pierde.
    expect(lockDe(updates)!.filters).toEqual([['id', 'd1'], ['status', 'creating'], ['pending_tournament_id', 'reservado']])
  })

  it('23505 en el insert (el intento anterior sí creó el torneo) → se recupera, NO se resetea el draft', async () => {
    const { client, updates, deletes } = fakeService({
      failOn: 'tournaments', tournamentsErrorCode: '23505', existingTournament: { id: 'reservado', slug: 'ya-existia', organizer_id: 'org-1', created_at: NOW.toISOString() },
    })
    const out = await lockAndPublish(client, draft(), config(), 'org-1', { now: NOW, tournamentId: 'reservado' })
    expect(out).toEqual({ kind: 'ok', tournamentId: 'reservado', slug: 'ya-existia', recovered: true })
    expect(updates.some((u) => u.patch.status === 'draft')).toBe(false)
    expect(cierreDe(updates)).toBeTruthy()
    expect(deletes).toEqual([])
  })

  it('otro fallo → compensa, vuelve a draft sin reserva (sólo si sigue siendo NUESTRO creating) y propaga', async () => {
    const { client, updates, deletes } = fakeService({ failOn: 'categories' })
    await expect(lockAndPublish(client, draft(), config(), 'org-1', { now: NOW, tournamentId: 'r' })).rejects.toThrow(/categories/)
    expect(deletes).toEqual(['r'])
    const reset = updates.at(-1)!
    expect(reset.patch).toEqual({ status: 'draft', pending_tournament_id: null })
    expect(reset.filters).toEqual([['id', 'd1'], ['status', 'creating'], ['pending_tournament_id', 'r']])
  })

  it("'archived' / 'created' → not_draft", async () => {
    const { client } = fakeService()
    expect(await lockAndPublish(client, draft({ status: 'archived' }), config(), 'org-1', { now: NOW })).toEqual({ kind: 'not_draft' })
    expect(await lockAndPublish(client, draft({ status: 'created', tournament_id: 't' }), config(), 'org-1', { now: NOW })).toEqual({ kind: 'not_draft' })
  })
})

describe('findRecoverableTournament / creatingIsStale', () => {
  it("'created' con torneo existente → ese torneo", async () => {
    const { client } = fakeService({ existingTournament: { id: 't', slug: 's', organizer_id: 'org-1' } })
    expect(await findRecoverableTournament(client, draft({ status: 'created', tournament_id: 't' }))).toEqual({ tournamentId: 't', slug: 's' })
  })

  it("'creating' VIEJO con el reservado ya insertado → cierra el draft y devuelve el torneo", async () => {
    const { client, updates } = fakeService({ existingTournament: { id: 'r', slug: 's', organizer_id: 'org-1', created_at: NOW.toISOString() } })
    const viejo = draft({ status: 'creating', pending_tournament_id: 'r', updated_at: new Date(NOW.getTime() - CREATING_STALE_MS - 1).toISOString() })
    const out = await findRecoverableTournament(client, viejo, NOW)
    expect(out).toEqual({ tournamentId: 'r', slug: 's' })
    expect(cierreDe(updates)!.patch.tournament_id).toBe('r')
  })

  it("'creating' RECIENTE no se recupera aunque el torneo exista: otro intento lo está cerrando", async () => {
    const { client, updates } = fakeService({ existingTournament: { id: 'r', slug: 's', organizer_id: 'org-1', created_at: NOW.toISOString() } })
    const reciente = draft({ status: 'creating', pending_tournament_id: 'r', updated_at: new Date(NOW.getTime() - 5_000).toISOString() })
    expect(await findRecoverableTournament(client, reciente, NOW)).toBeNull()
    expect(updates).toEqual([])
  })

  it("'creating' cuyo reservado no existe, o 'draft' → null (hay que publicar)", async () => {
    const { client } = fakeService({ existingTournament: null })
    const viejo = draft({ status: 'creating', pending_tournament_id: 'r', updated_at: null })
    expect(await findRecoverableTournament(client, viejo, NOW)).toBeNull()
    expect(await findRecoverableTournament(client, draft(), NOW)).toBeNull()
  })

  it('creatingIsStale: umbral de 60 s; sin updated_at cuenta como viejo', () => {
    expect(creatingIsStale(draft({ status: 'creating', updated_at: new Date(NOW.getTime() - 1_000).toISOString() }), NOW)).toBe(false)
    expect(creatingIsStale(draft({ status: 'creating', updated_at: new Date(NOW.getTime() - 61_000).toISOString() }), NOW)).toBe(true)
    expect(creatingIsStale(draft({ status: 'creating', updated_at: null }), NOW)).toBe(true)
    expect(creatingIsStale(draft({ status: 'draft' }), NOW)).toBe(false)
  })
})

describe('the draft collaborators become tournament admins before the draft is closed', () => {
  const COLLABORATORS = [{ user_id: 'max', added_by: 'org-1' }, { user_id: 'org-1', added_by: 'org-1' }]

  it('copies every collaborator but the owner as admin, idempotently, then closes', async () => {
    const { client, upserts, updates } = fakeService({ collaborators: COLLABORATORS })
    const out = await lockAndPublish(client, draft(), config(), 'org-1', { now: NOW, tournamentId: 'r' })
    expect(out.kind).toBe('ok')
    expect(upserts).toEqual([{
      table: 'tournament_members',
      rows: { tournament_id: 'r', user_id: 'max', role: 'admin', added_by: 'org-1' },
      options: { onConflict: 'tournament_id,user_id', ignoreDuplicates: true },
    }])
    expect(cierreDe(updates)).toBeTruthy()
  })

  it('without collaborators nothing is written to tournament_members', async () => {
    const { client, upserts } = fakeService()
    await lockAndPublish(client, draft(), config(), 'org-1', { now: NOW })
    expect(upserts).toEqual([])
  })

  it('a failed copy leaves the draft creating with its reservation (never reset, never compensated) and propagates', async () => {
    const { client, updates, deletes } = fakeService({ collaborators: COLLABORATORS, membersErrorCode: '57014' })
    await expect(lockAndPublish(client, draft(), config(), 'org-1', { now: NOW, tournamentId: 'r' })).rejects.toThrow(/tournament_members/)
    expect(cierreDe(updates)).toBeUndefined()
    expect(updates.some((u) => u.patch.status === 'draft')).toBe(false)
    expect(deletes).toEqual([])
  })

  it('a row rejected for good (deleted account, 23503) is skipped and reported; the rest are copied and the draft closes', async () => {
    const collaborators = [{ user_id: 'gone', added_by: 'org-1' }, ...COLLABORATORS]
    const { client, upserts, updates } = fakeService({ collaborators, memberErrorCodes: { gone: '23503' } })
    expect((await lockAndPublish(client, draft(), config(), 'org-1', { now: NOW, tournamentId: 'r' })).kind).toBe('ok')
    expect(upserts.map((u) => (u.rows as { user_id: string }).user_id)).toEqual(['gone', 'max'])
    expect(cierreDe(updates)).toBeTruthy()
    expect(captureError).toHaveBeenCalledWith(
      expect.objectContaining({ code: '23503' }),
      expect.objectContaining({ context: 'publishDraft.copyCollaborator', meta: expect.objectContaining({ userId: 'gone' }) }),
    )
  })

  it('a failed collaborators read behaves the same', async () => {
    const { client, updates } = fakeService({ collaborators: COLLABORATORS, failOn: 'tournament_draft_collaborators' })
    await expect(lockAndPublish(client, draft(), config(), 'org-1', { now: NOW, tournamentId: 'r' })).rejects.toThrow(/collaborators/)
    expect(cierreDe(updates)).toBeUndefined()
    expect(updates.some((u) => u.patch.status === 'draft')).toBe(false)
  })

  it('the stale-creating recovery copies them before closing', async () => {
    const { client, upserts, updates } = fakeService({
      collaborators: COLLABORATORS, existingTournament: { id: 'r', slug: 's', organizer_id: 'org-1', created_at: NOW.toISOString() },
    })
    const viejo = draft({ status: 'creating', pending_tournament_id: 'r', updated_at: new Date(NOW.getTime() - CREATING_STALE_MS - 1).toISOString() })
    expect(await findRecoverableTournament(client, viejo, NOW)).toEqual({ tournamentId: 'r', slug: 's' })
    expect(upserts.map((u) => (u.rows as { user_id: string }).user_id)).toEqual(['max'])
    expect(cierreDe(updates)).toBeTruthy()
  })

  it('the 23505 recovery copies them too', async () => {
    const { client, upserts } = fakeService({
      collaborators: COLLABORATORS, failOn: 'tournaments', tournamentsErrorCode: '23505',
      existingTournament: { id: 'r', slug: 's', organizer_id: 'org-1', created_at: NOW.toISOString() },
    })
    expect((await lockAndPublish(client, draft(), config(), 'org-1', { now: NOW, tournamentId: 'r' })).kind).toBe('ok')
    expect(upserts).toHaveLength(1)
  })

  it('before the members migration is applied the copy is skipped and the draft still closes', async () => {
    const { client, updates } = fakeService({ collaborators: COLLABORATORS, membersErrorCode: 'PGRST205' })
    expect((await lockAndPublish(client, draft(), config(), 'org-1', { now: NOW })).kind).toBe('ok')
    expect(cierreDe(updates)).toBeTruthy()
  })
})

describe('la reserva solo se retoma si el torneo lo creó este borrador', () => {
  const COLABORADORES = [{ user_id: 'org-1', added_by: 'org-1' }, { user_id: 'max', added_by: 'org-1' }]
  const RESERVADO_EL = new Date(NOW.getTime() - CREATING_STALE_MS - 1)
  const viejo = draft({ status: 'creating', pending_tournament_id: 'r', updated_at: RESERVADO_EL.toISOString() })
  const NO_SUYOS = [
    ['de otro organizador', { id: 'r', slug: 's', organizer_id: 'org-2', created_at: NOW.toISOString() }],
    ['del mismo dueño pero anterior a la reserva', { id: 'r', slug: 's', organizer_id: 'org-1', created_at: new Date(RESERVADO_EL.getTime() - 1).toISOString() }],
  ] as const

  it.each(NO_SUYOS)("'creating' viejo con la reserva en un torneo %s → null, sin escribir nada", async (_caso, torneo) => {
    const { client, upserts, updates } = fakeService({ collaborators: COLABORADORES, existingTournament: torneo })
    expect(await findRecoverableTournament(client, viejo, NOW)).toBeNull()
    expect(upserts).toEqual([])
    expect(updates).toEqual([])
  })

  it.each(NO_SUYOS)('publicar con la reserva en un torneo %s → id nuevo en ese mismo intento', async (_caso, torneo) => {
    const { client, upserts, updates } = fakeService({ collaborators: COLABORADORES, existingTournament: torneo })
    const out = await lockAndPublish(client, viejo, config(), 'org-1', { now: NOW })
    expect(out).toMatchObject({ kind: 'ok', recovered: false })
    expect((out as { tournamentId: string }).tournamentId).not.toBe('r')
    expect(upserts.map((u) => (u.rows as { tournament_id: string }).tournament_id)).not.toContain('r')
    // El lock sigue comparando con la reserva que se leyó.
    expect(lockDe(updates)!.filters).toContainEqual(['pending_tournament_id', 'r'])
  })

  it("un borrador en 'draft' nunca usa la reserva que traiga", async () => {
    const { client, inserts } = fakeService()
    const out = await lockAndPublish(client, draft({ pending_tournament_id: 'r' }), config(), 'org-1', { now: NOW })
    expect(out.kind).toBe('ok')
    expect((inserts.find((x) => x.table === 'tournaments')!.rows as { id: string }).id).not.toBe('r')
  })

  it.each(NO_SUYOS)('23505 contra un torneo %s → falla, no copia miembros y suelta la reserva', async (_caso, torneo) => {
    const { client, upserts, updates, deletes } = fakeService({
      collaborators: COLABORADORES, failOn: 'tournaments', tournamentsErrorCode: '23505', existingTournament: torneo,
    })
    await expect(lockAndPublish(client, viejo, config(), 'org-1', { now: NOW, tournamentId: 'r' })).rejects.toThrow(/tournaments/)
    expect(upserts).toEqual([])
    expect(cierreDe(updates)).toBeUndefined()
    expect(deletes).toEqual([])
    expect(updates.at(-1)!.patch).toEqual({ status: 'draft', pending_tournament_id: null })
  })

  it("'created' que apunta a un torneo de otro organizador → null", async () => {
    const { client } = fakeService({ existingTournament: NO_SUYOS[0][1] })
    expect(await findRecoverableTournament(client, draft({ status: 'created', tournament_id: 'r' }))).toBeNull()
  })
})
