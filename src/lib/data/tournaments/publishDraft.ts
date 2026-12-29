// src/lib/data/tournaments/publishDraft.ts
//
// Publicar un draft = materializar un `TournamentConfig` en las tablas del
// torneo: `tournaments` + `categories` + `tournament_prizes` +
// `tournament_rounds` (rondas 2..N). Es la única función que conoce el orden
// de los inserts, la compensación si alguno falla y la IDEMPOTENCIA del
// reintento.
//
// Antes vivía inline en `api/torneos/draft/[id]/create-tournament/route.ts`
// (regla "el que toca, ordena": el handler queda delgado — auth, gates,
// respuesta — y la orquestación de datos vive acá, testeable con un cliente
// falso y contra la base real en src/__tests__/integration/publish-draft.test.ts).
//
// Transacción simulada con compensación: si un insert posterior al de
// `tournaments` falla, se borra el torneo y el cascade FK (ON DELETE CASCADE
// en categories / tournament_prizes / tournament_rounds / players / rounds)
// limpia los hijos. Equivale a un rollback hasta que el cliente JS exponga
// BEGIN/COMMIT.
//
// Idempotencia (re-review #421): el id del torneo se genera ACÁ y se reserva
// en `tournament_drafts.pending_tournament_id` (columna SIN FK — `tournament_id`
// la tiene y no se puede escribir antes de que el torneo exista) con un lock
// compare-and-set sobre el status. Un reintento encuentra el torneo por ese id
// y cierra el draft en vez de duplicarlo o de rechazarlo para siempre.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { TournamentConfig } from '@/lib/draft/types'
import { captureError } from '@/lib/error-tracking'
import { esColumnaAusente, esTablaAusente, isDataRejection } from '@/lib/data/pg-errors'
import { TOURNAMENT_ADMIN_ROLE } from '@/golf/torneo/permissions'
import { MENSAJE_LLAVE_NO_DISPONIBLE_AL_PUBLICAR, MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES } from '@/golf/tournament-config-validator'
import { fichaVigenteParaGuardar } from '@/lib/data/courses'
import { mapCategoryForInsert } from './categories'
import {
  genTournamentCode,
  mapTournamentForInsert,
  type TournamentInsertRow,
} from './createTournament'
import { insertarConSlugLimpio } from './slug-torneo'
import { mapPrizeForInsert } from './prizes'
import { mapTournamentRoundsForInsert } from './rounds'

/** Cliente con permisos de escritura sobre las tablas del torneo (service role). */
type WriterClient = Pick<SupabaseClient, 'from'>

/** Error de un paso de la publicación, con el código Postgres si lo hubo. */
export class PublishError extends Error {
  constructor(
    message: string,
    /** `23505` = el torneo con ese id ya existe (otro intento lo creó). */
    public readonly code: string | null = null,
  ) {
    super(message)
    this.name = 'PublishError'
  }
}

const UNIQUE_VIOLATION = '23505'

export interface PublishDraftResult {
  tournamentId: string
  slug: string
}

export interface PublishDraftMeta {
  organizerId: string
  /**
   * Id del torneo, generado por el caller ANTES de insertar y anotado en el
   * draft: así un reintento puede saber si el torneo ya existe en vez de
   * crear un duplicado. Sin él, lo genera la base.
   */
  tournamentId?: string
  /** Inyectables para tests; en producción salen de los generadores. */
  slug?: string
  code?: string
}

/**
 * Las columnas que se pueden quitar de la fila si la base todavía no las tiene (migración esperando aprobación), porque
 * el torneo se juega igual: sin `first_tee_time` el panel parte de la hora por defecto; sin `desempate` todo torneo
 * desempata por los últimos hoyos (por eso la migración va ANTES de promover: «queda empate» no tendría dónde quedar).
 */
const COLUMNAS_QUITABLES = ['first_tee_time', 'desempate'] as const

/**
 * Inserta la fila del torneo, reintentando sin las `COLUMNAS_QUITABLES` que la base no tenga. Cualquier otro error se devuelve tal cual (el slug repetido lo maneja `insertarConSlugLimpio`). `stableford_points` NO se
 * tolera: solo viaja con una tabla propia, y quitarla haría puntuar el torneo con la oficial sin que nadie lo sepa.
 */
export async function insertarTorneoTolerante(service: WriterClient, fila: TournamentInsertRow & { id?: string }) {
  const insertar = (f: Partial<typeof fila>) => service.from('tournaments').insert(f).select('id, slug').single()
  let actual: Partial<typeof fila> = fila
  let intento = await insertar(actual)
  // PostgREST nombra una columna ausente por vez: a lo más un reintento por cada una.
  for (let i = 0; i < COLUMNAS_QUITABLES.length; i++) {
    const falta = COLUMNAS_QUITABLES.find((c) => c in actual && esColumnaAusente(intento.error, c))
    if (!falta) break
    void captureError(intento.error, { context: `publishDraft.${falta}_ausente`, level: 'warning' })
    const { [falta]: _sinColumna, ...resto } = actual
    actual = resto
    intento = await insertar(actual)
  }
  return intento
}

/**
 * Inserta el torneo y sus hijos. Lanza `PublishError` con el paso que falló
 * (`categories: ...`, `tournament_rounds: ...`) después de compensar.
 */
export async function publishTournamentFromConfig(
  service: WriterClient,
  config: TournamentConfig,
  meta: PublishDraftMeta,
): Promise<PublishDraftResult> {
  // Un borrador armado antes de «FedeGolf manda» puede traer la ficha manual archivada: cada ronda se publica sobre
  // la ficha vigente (LB-21). Si la lectura falla, queda la que traía.
  config = await conCanchasVigentes(service, config)
  const code = meta.code ?? genTournamentCode()

  // El slug sale limpio del nombre si está libre; si no, con sufijo (`insertarConSlugLimpio`). Uno inyectado (tests) va tal cual.
  const insertarCon = (slug: string) => {
    const fila: TournamentInsertRow & { id?: string } = mapTournamentForInsert(config, {
      organizerId: meta.organizerId,
      slug,
      code,
    })
    if (meta.tournamentId) fila.id = meta.tournamentId
    return insertarTorneoTolerante(service, fila)
  }
  const { data: tour, error: tErr } = meta.slug
    ? await insertarCon(meta.slug)
    : (await insertarConSlugLimpio(config.name, insertarCon)).resultado

  // Tabla propia sin la columna en la base: `insertarTorneoTolerante` no la quita (puntuaría con la oficial); el
  // organizador lee por qué en vez del error de PostgREST.
  if (esColumnaAusente(tErr, 'stableford_points')) throw new PublishError(MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES, tErr?.code ?? null)
  // Lo mismo con la llave: sin la columna, el torneo se jugaría uno contra uno.
  if (esColumnaAusente(tErr, 'bracket_mode')) throw new PublishError(MENSAJE_LLAVE_NO_DISPONIBLE_AL_PUBLICAR, tErr?.code ?? null)
  if (tErr || !tour) throw new PublishError(tErr?.message || 'Error creando tournament', tErr?.code ?? null)
  const tournamentId = (tour as { id: string; slug: string }).id
  const tournamentSlug = (tour as { id: string; slug: string }).slug

  try {
    // Categorías — mapeo centralizado: gender + default_tee_color ya no se
    // pierden entre el wizard y la tabla.
    const cats = config.categories.map((c) => mapCategoryForInsert(c, tournamentId))
    if (cats.length > 0) {
      const { error } = await service.from('categories').insert(cats)
      if (error) throw new PublishError(`categories: ${error.message}`, error.code ?? null)
    }

    const prizes = config.prizes.map((p) => mapPrizeForInsert(p, tournamentId, config.format))
    if (prizes.length > 0) {
      const { error } = await service.from('tournament_prizes').insert(prizes)
      if (error) throw new PublishError(`prizes: ${error.message}`, error.code ?? null)
    }

    // Rondas 2..N: cancha/fecha/hoyos PROPIOS de cada ronda. La ronda 1 ya
    // viajó en la fila de `tournaments`. (Antes esto iba a `rounds`, la tabla
    // de tarjetas por jugador, que no tiene esas columnas — bug P0 652707d2.)
    const extraRounds = mapTournamentRoundsForInsert(config, tournamentId)
    if (extraRounds.length > 0) {
      const { error } = await service.from('tournament_rounds').insert(extraRounds)
      if (error) throw new PublishError(`tournament_rounds: ${error.message}`, error.code ?? null)
    }
  } catch (err) {
    await compensate(service, tournamentId)
    throw err
  }

  return { tournamentId, slug: tournamentSlug }
}

/**
 * Cada ronda del borrador sobre la ficha vigente (`fichaVigenteParaGuardar`). La ruta la llama antes de validar y del
 * gate de aptitud; `publishTournamentFromConfig` la repite como red (idempotente). Si la lectura falla, cada ronda
 * queda con la ficha que traía.
 */
export async function conCanchasVigentes(service: WriterClient, config: TournamentConfig): Promise<TournamentConfig> {
  const rounds = await Promise.all(config.rounds.map(async (r) => {
    const vigente = await fichaVigenteParaGuardar(service, r.course_id)
    return vigente ? { ...r, course_id: vigente.id } : r
  }))
  return { ...config, rounds }
}

/** Borra el torneo recién creado; el cascade FK limpia los hijos. */
async function compensate(service: WriterClient, tournamentId: string): Promise<void> {
  const { error } = await service.from('tournaments').delete().eq('id', tournamentId)
  if (error) {
    void captureError(error, {
      context: 'publishDraft.rollback',
      level: 'error',
      meta: { tournamentId, nota: 'torneo huérfano: el delete de compensación falló' },
    })
  }
}

// ═══════════════════════════════════════════════════════════
// Publicación IDEMPOTENTE con lock compare-and-set
// ═══════════════════════════════════════════════════════════

/** Lo que el orquestador necesita del draft (columnas de `tournament_drafts`). */
export interface DraftForPublish {
  id: string
  owner_id: string
  status: string
  tournament_id: string | null
  pending_tournament_id: string | null
  updated_at: string | null
}

/** Columnas del draft que hay que traer para `lockAndPublish`. Fuente única del SELECT. */
export const DRAFT_FOR_PUBLISH_SELECT = 'id, owner_id, config, status, tournament_id, pending_tournament_id, updated_at'

/**
 * Un draft en 'creating' más nuevo que esto tiene OTRO intento en curso
 * (un doble click, dos pestañas): se responde 409 y no se toca. Más viejo,
 * el intento anterior murió (deploy, timeout de Vercel) y se retoma.
 */
export const CREATING_STALE_MS = 60_000

export function creatingIsStale(draft: Pick<DraftForPublish, 'status' | 'updated_at'>, now: Date): boolean {
  if (draft.status !== 'creating') return false
  const t = draft.updated_at ? Date.parse(draft.updated_at) : NaN
  if (Number.isNaN(t)) return true
  return now.getTime() - t > CREATING_STALE_MS
}

export type PublishOutcome =
  | { kind: 'ok'; tournamentId: string; slug: string; recovered: boolean }
  /** El draft no está en un estado publicable. */
  | { kind: 'not_draft' }
  /** Otro intento está creando el torneo ahora mismo. */
  | { kind: 'in_progress' }
  /** El lock lo ganó otro intento entre el SELECT y el UPDATE. */
  | { kind: 'lock_lost' }

type PublishedTournament = { id: string; slug: string; organizer_id: string; created_at: string | null }

async function tournamentById(service: WriterClient, id: string): Promise<PublishedTournament | null> {
  const { data, error } = await service.from('tournaments').select('id, slug, organizer_id, created_at').eq('id', id).maybeSingle()
  if (error) throw new PublishError(`tournaments: ${error.message}`, error.code ?? null)
  return (data as PublishedTournament | null) ?? null
}

/**
 * ¿Este torneo lo creó ESTE borrador? Tiene que ser de su dueño (quien publica es siempre el dueño) y haber nacido
 * después de la reserva: la base pone `updated_at` en cada cambio del borrador y el insert del torneo viene después del
 * lock. Un torneo que ya existía cuando se escribió la reserva no se retoma ni recibe los colaboradores del borrador.
 */
function esDeEsteBorrador(t: PublishedTournament, draft: DraftForPublish): boolean {
  const reservado = Date.parse(draft.updated_at ?? '')
  const nacido = Date.parse(t.created_at ?? '')
  return t.organizer_id === draft.owner_id && nacido >= reservado
}

/**
 * The draft's collaborators become admins of the tournament (ON CONFLICT DO NOTHING, so a retry is harmless). Written
 * with the service role: `add_tournament_member` requires a session holding members.manage, and there is none here.
 * Row by row: one the database rejects for good (e.g. 23503, the collaborator's account was deleted) is skipped and
 * reported, never blocking the tournament. Any other failure throws before the draft is marked 'created': it stays
 * 'creating' with its reservation and the existing recovery copies again.
 */
async function copyCollaboratorsAsAdmins(
  service: WriterClient,
  draftId: string,
  tournament: { id: string; organizer_id: string },
): Promise<void> {
  const { data, error } = await service
    .from('tournament_draft_collaborators')
    .select('user_id, added_by')
    .eq('draft_id', draftId)
  if (error) throw new PublishError(`collaborators: ${error.message}`, error.code ?? null)
  const rows = ((data ?? []) as { user_id: string; added_by: string | null }[])
    .filter((c) => c.user_id !== tournament.organizer_id)
    .map((c) => ({ tournament_id: tournament.id, user_id: c.user_id, role: TOURNAMENT_ADMIN_ROLE, added_by: c.added_by }))
  for (const row of rows) {
    const { error: insErr } = await service
      .from('tournament_members')
      .upsert(row, { onConflict: 'tournament_id,user_id', ignoreDuplicates: true })
    // Before the members migration is applied there is nowhere to copy to; its backfill copies them later.
    if (esTablaAusente(insErr)) return
    if (isDataRejection(insErr)) {
      void captureError(insErr, {
        context: 'publishDraft.copyCollaborator',
        level: 'warning',
        meta: { draftId, tournamentId: tournament.id, userId: row.user_id },
      })
    } else if (insErr) {
      throw new PublishError(`tournament_members: ${insErr.message}`, insErr.code ?? null)
    }
  }
}

/** Cierra el draft: sus colaboradores pasan a admin y queda 'created' + el id real (recién ahora satisface la FK). */
async function closeDraft(service: WriterClient, draftId: string, tournament: { id: string; organizer_id: string }): Promise<void> {
  await copyCollaboratorsAsAdmins(service, draftId, tournament)
  const tournamentId = tournament.id
  const { error } = await service
    .from('tournament_drafts')
    .update({ status: 'created', tournament_id: tournamentId, pending_tournament_id: null })
    .eq('id', draftId)
  if (error) {
    // El torneo YA existe y es válido: se deja rastro y el próximo POST lo
    // encuentra por `pending_tournament_id` y termina el cierre.
    void captureError(error, {
      context: 'publishDraft.closeDraft',
      level: 'warning',
      meta: { draftId, tournamentId },
    })
  }
}

/**
 * ¿Un intento anterior ya dejó el torneo creado? Si el draft está 'created'
 * con su torneo, o 'creating' con el torneo reservado ya insertado, devuelve
 * ese torneo (y en el segundo caso cierra el draft). Va ANTES de validar el
 * config: un draft ya publicado no se vuelve a validar ni a publicar.
 */
export async function findRecoverableTournament(
  service: WriterClient,
  draft: DraftForPublish,
  now: Date = new Date(),
): Promise<PublishDraftResult | null> {
  if (draft.status === 'created' && draft.tournament_id) {
    const t = await tournamentById(service, draft.tournament_id)
    return t && t.organizer_id === draft.owner_id ? { tournamentId: t.id, slug: t.slug } : null
  }
  // Un 'creating' RECIENTE tiene otro intento en curso: no se le cierra el
  // draft por debajo (podría estar a mitad de los inserts hijos y compensar
  // después). El handler responde 409 y el cliente reintenta más tarde.
  if (draft.status === 'creating' && draft.pending_tournament_id && creatingIsStale(draft, now)) {
    const t = await tournamentById(service, draft.pending_tournament_id)
    if (!t || !esDeEsteBorrador(t, draft)) return null
    await closeDraft(service, draft.id, t)
    return { tournamentId: t.id, slug: t.slug }
  }
  return null
}

/**
 * Toma el lock (compare-and-set sobre el status que el caller LEYÓ), publica
 * con el id reservado y cierra el draft. Pura orquestación: el caller ya
 * validó el config y los gates.
 *
 *  - 'draft' → lock → publicar → 'created'.
 *  - 'creating' reciente → `in_progress` (409): hay otro intento en curso.
 *  - 'creating' viejo → se retoma con el MISMO id reservado; si el torneo
 *    aparece con 23505 (lo creó el otro intento después de todo), se recupera
 *    en vez de resetear el draft.
 *  - Cualquier otro status → `not_draft`.
 */
export async function lockAndPublish(
  service: WriterClient,
  draft: DraftForPublish,
  config: TournamentConfig,
  organizerId: string,
  opts: { now?: Date; tournamentId?: string } = {},
): Promise<PublishOutcome> {
  const now = opts.now ?? new Date()
  if (draft.status !== 'draft' && !creatingIsStale(draft, now)) {
    return draft.status === 'creating' ? { kind: 'in_progress' } : { kind: 'not_draft' }
  }

  // Solo un 'creating' tiene una reserva que retomar (volver a 'draft' la borra), y no si ese id ya es de otro torneo:
  // ahí se publica con un id nuevo.
  let reserva = draft.status === 'creating' ? draft.pending_tournament_id : null
  if (reserva) {
    const ocupado = await tournamentById(service, reserva)
    if (ocupado && !esDeEsteBorrador(ocupado, draft)) reserva = null
  }
  const tournamentId = opts.tournamentId ?? reserva ?? crypto.randomUUID()

  // Lock CAS: sólo gana quien encuentra el draft EXACTAMENTE como lo leyó —
  // mismo status Y misma reserva (otro intento pudo haber reservado otro id
  // entre el SELECT y este UPDATE).
  let lock = service
    .from('tournament_drafts')
    .update({ status: 'creating', pending_tournament_id: tournamentId })
    .eq('id', draft.id)
    .eq('status', draft.status)
  lock = draft.pending_tournament_id
    ? lock.eq('pending_tournament_id', draft.pending_tournament_id)
    : lock.is('pending_tournament_id', null)
  const { data: locked, error: lockErr } = await lock.select('id')
  if (lockErr) throw new PublishError(`lock: ${lockErr.message}`, lockErr.code ?? null)
  if (!locked || (locked as unknown[]).length === 0) return { kind: 'lock_lost' }

  let slug: string
  try {
    slug = (await publishTournamentFromConfig(service, config, { organizerId, tournamentId })).slug
  } catch (err) {
    // 23505 en el id reservado: el torneo YA existe (lo terminó el intento
    // anterior mientras este lo daba por muerto). NO se resetea el draft: se
    // cierra con ese torneo.
    if (err instanceof PublishError && err.code === UNIQUE_VIOLATION) {
      const t = await tournamentById(service, tournamentId)
      if (t && esDeEsteBorrador(t, draft)) {
        await closeDraft(service, draft.id, t)
        return { kind: 'ok', tournamentId: t.id, slug: t.slug, recovered: true }
      }
    }
    // `publishTournamentFromConfig` ya compensó. Volver a 'draft' (sin
    // reserva) para que el organizador pueda reintentar — sólo si el draft
    // sigue siendo EL NUESTRO ('creating' con nuestra reserva): un intento
    // posterior que ya tomó el lock no se pisa.
    await service
      .from('tournament_drafts')
      .update({ status: 'draft', pending_tournament_id: null })
      .eq('id', draft.id)
      .eq('status', 'creating')
      .eq('pending_tournament_id', tournamentId)
    throw err
  }
  // Outside the try: the tournament exists, so a failure closing the draft must never reset it (a retry would duplicate).
  await closeDraft(service, draft.id, { id: tournamentId, organizer_id: organizerId })
  return { kind: 'ok', tournamentId, slug, recovered: false }
}
