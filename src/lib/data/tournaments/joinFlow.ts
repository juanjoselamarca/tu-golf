/**
 * Capa de datos del flow de inscripcion al torneo (/torneo/[slug]/unirse).
 *
 * Por que vive aca y no en src/app/torneo/[slug]/unirse/:
 *   regla "el que toca, ordena" — la UI NO hace supabase.from() directo.
 *
 * Modelo de autorizacion:
 *   El slug es un identificador publico (derivable del nombre del torneo),
 *   NO una credencial. La credencial real es auth.uid() — validada en cada
 *   route handler antes de invocar estas funciones. La visibilidad de
 *   tournaments por status se re-implementa aca a mano (espejo de la RLS
 *   original, ver supabase/migrations/20260313193824_initial_schema.sql:249-251) porque
 *   usamos createAdminClient para bypassear el filtro RLS que rompia
 *   el caso "invitado autenticado intenta ver torneo open" — bug 5c739d82.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { getTournamentAccess } from './access'
import { captureError } from '@/lib/error-tracking'
import { leerConColumnaOpcional } from '@/lib/data/pg-errors'
import {
  enrollPlayer,
  tournamentCapacity,
  type EnrollResult,
  type CapacityInfo,
} from './enrollPlayer'
import { FICHA_EN_BORRADOR, type FichaEnBorrador, TORNEO_VISIBLE_PUBLICO_STATUSES, torneoEnBorrador, torneoVisiblePublicamente } from '@/golf/tournament-status'
import type { TorneoConFechas } from '@/golf/tournament-live-status'

const PUBLIC_VISIBLE_STATUSES = TORNEO_VISIBLE_PUBLICO_STATUSES

type PublicStatus = (typeof PUBLIC_VISIBLE_STATUSES)[number]

export interface JoinInfoCourse {
  nombre: string
  ciudad: string
  slope_rating: number | null
  course_rating: number | null
  par_total: number | null
  /** Club FedeGolf de la cancha (opcional: lo leen solo las pantallas que nombran el club). */
  fedegolf_club_id?: number | null
}

export interface JoinInfoTournament {
  id: string
  name: string
  slug: string
  format: string
  formato_juego: string | null
  /** 'neto' | 'gross' (null en torneos viejos): la fila «Formato» de la invitación. */
  modo_juego: string | null
  /** 9 o 18, y el hoyo de salida: el nueve que juega la fila «Dónde» (`rotuloDelNueve`). */
  hole_count: number | null
  hoyo_inicio: number | null
  status: string
  organizer_id: string
  hcp_calc_mode: string | null
  date_start: string | null
  date_end: string | null
  codigo: string | null
  course_name: string | null
  course_id: string | null
  /** Tee del torneo: el que se preselecciona al invitado si calza con uno de la cancha. */
  tees: string | null
  courses: JoinInfoCourse | null
  /** `tournaments.stableford_points` (20261219120000): la fila «Formato» dice «puntos propios». Ausente sin la columna. */
  stableford_points?: unknown
}

export interface JoinInfoProfile {
  name: string
  indice: number | null
  /** Se congela en `players.genero` al inscribirse. */
  genero: string | null
}

export interface JoinInfoPayload {
  tournament: JoinInfoTournament
  profile: JoinInfoProfile | null
  alreadyRegistered: boolean
  /** Cupo del torneo (full/maxPlayers/approved). Fuente única `tournamentCapacity`
   *  — para que la UI muestre "torneo completo" ANTES de que el jugador choque
   *  contra el 409 del RPC (cuyo mensaje está escrito para el organizador). */
  capacity: CapacityInfo
  /** Tiene tournament.view (dueño o miembro): la pantalla le ofrece el panel en vez de inscribirse. */
  esOrganizador: boolean
}

/** ¿Un visitante cualquiera (sin ser el organizador) puede ver el torneo en este estado? */
export function esVisiblePublicamente(status: string): boolean {
  return torneoVisiblePublicamente(status)
}

/** El código que se tipea a mano ("abc 123", con espacios o minúsculas) → "ABC123". */
export function normalizarCodigoTorneo(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase()
}

const PLAZO_BUSQUEDA_CODIGO_MS = 10_000

export type BusquedaPorCodigo =
  | { ok: true; slug: string }
  | { ok: false; motivo: 'no_existe' | 'sin_conexion' }

/**
 * Slug del torneo a partir del código de /torneo/unirme. Corre con el cliente de la
 * sesión: la RLS de `tournaments` ya oculta los borradores ajenos.
 * Distingue "no existe" de "no se pudo consultar": con mala señal en la cancha, el
 * jugador veía "no se encontró un torneo con ese código" y creía que el código estaba malo.
 */
export async function buscarSlugPorCodigo(supabase: SupabaseClient, codigo: string): Promise<BusquedaPorCodigo> {
  const { data, error } = await supabase
    .from('tournaments')
    .select('slug')
    .eq('codigo', normalizarCodigoTorneo(codigo))
    // Señal colgada (conectado pero sin respuesta): sin tope, el botón quedaba en "Buscando..."
    // para siempre. El abort llega como `error` → sin_conexion.
    .abortSignal(AbortSignal.timeout(PLAZO_BUSQUEDA_CODIGO_MS))
    .maybeSingle()
  if (error) return { ok: false, motivo: 'sin_conexion' }
  const slug = (data as { slug: string | null } | null)?.slug
  return slug ? { ok: true, slug } : { ok: false, motivo: 'no_existe' }
}

/** Columnas de la ficha del torneo que ve quien se inscribe, con o sin sesión (una sola lista: antes eran dos y divergieron). */
const COLUMNAS_FICHA =
  'id, name, slug, format, formato_juego, modo_juego, hole_count, hoyo_inicio, status, organizer_id, hcp_calc_mode, date_start, date_end, codigo, course_name, course_id, tees, courses(nombre, ciudad, slope_rating, course_rating, par_total, fedegolf_club_id)'

/**
 * La fila de la ficha con `stableford_points` (20261219120000, «puntos propios» en la fila Formato). Si la base todavía
 * no tiene esa columna (y solo por ESA columna) se lee sin ella: la ficha se muestra igual, con la oficial.
 */
function leerFicha(admin: SupabaseClient, slug: string) {
  return leerConColumnaOpcional((cols) => admin.from('tournaments').select(cols).eq('slug', slug).maybeSingle(), COLUMNAS_FICHA, 'stableford_points')
}

export { FICHA_EN_BORRADOR, type FichaEnBorrador }

/** Ficha no visible: borrador (se dice, sin datos) o nada (404). */
function sinFicha(status: string | null | undefined): FichaEnBorrador | null {
  return torneoEnBorrador(status) ? FICHA_EN_BORRADOR : null
}

/** Ficha pública del torneo para un visitante sin sesión; FICHA_EN_BORRADOR si sigue en borrador; null si no existe o no es visible. */
export async function fetchJoinInfoPublica(
  admin: SupabaseClient,
  slug: string,
): Promise<JoinInfoTournament | FichaEnBorrador | null> {
  // "No pude preguntar" no es "no existe": un error de la base sube como 500 y el hook ofrece reintentar.
  const { data: tournament, error } = await leerFicha(admin, slug)
  if (error) throw error
  if (!tournament) return null
  const t = tournament as unknown as JoinInfoTournament
  return esVisiblePublicamente(t.status) ? t : sinFicha(t.status)
}

export async function fetchJoinInfo(
  admin: SupabaseClient,
  slug: string,
  userId: string
): Promise<JoinInfoPayload | FichaEnBorrador | null> {
  const { data: tournament, error } = await leerFicha(admin, slug)

  if (error) throw error
  if (!tournament) return null
  const t = tournament as unknown as JoinInfoTournament
  // In a draft the permission decides visibility (a failed read throws: 500 and retry); on a public tournament it only
  // adds the organizer extras, so a failed read hides them and is reported.
  const publico = esVisiblePublicamente(t.status)
  const accessP = getTournamentAccess(admin, t, userId)
  const esOrganizadorP = publico
    ? accessP.then(
        (access) => access.can('tournament.view'),
        (err) => {
          void captureError(err, { context: 'join-info.tournament-access', level: 'warning' })
          return false
        },
      )
    : accessP.then((access) => access.can('tournament.view'))
  if (!publico && !(await esOrganizadorP)) return sinFicha(t.status)

  const [{ data: profile, error: errorPerfil }, { data: existing, error: errorInscripcion }, capacity, esOrganizador] = await Promise.all([
    admin.from('profiles').select('name, indice, genero').eq('id', userId).maybeSingle(),
    admin
      .from('players')
      .select('id')
      .eq('tournament_id', t.id)
      .eq('user_id', userId)
      .maybeSingle(),
    tournamentCapacity(admin, t.id),
    esOrganizadorP,
  ])
  // "No pude leer" no es "sin perfil" ni "no inscrito": con `profile: null` la pantalla dejaba «Inscribirme»
  // deshabilitado sin explicación y el POST respondía «Necesitas tu índice» a quien sí lo tiene. El error sube
  // (500) y la pantalla ofrece reintentar. El cupo no se exige aquí: lo hace atómico el RPC `enroll_player`.
  if (errorPerfil) throw errorPerfil
  if (errorInscripcion) throw errorInscripcion

  return {
    tournament: t,
    profile: (profile as JoinInfoProfile | null) ?? null,
    alreadyRegistered: !!existing,
    capacity,
    esOrganizador,
  }
}

/** @deprecated Usar `EnrollResult` de `./enrollPlayer`. Alias por compatibilidad. */
export type RegisterResult = EnrollResult

/**
 * Inscripción self-service (jugador se anota solo desde `/torneo/[slug]/unirse`).
 * Wrapper delgado sobre la fuente única `enrollPlayer`: aplica el gate de status
 * ('open') y el cupo. El course handicap ya viene resuelto por el route handler
 * con `resolverCourseHandicap` (misma fórmula que usa el organizador).
 */
export async function registerPlayerAndRound(
  admin: SupabaseClient,
  args: {
    tournamentId: string
    torneo: TorneoConFechas
    userId: string
    courseHandicap: number | null
    /** `profiles.genero` del jugador; se congela en `players.genero`. */
    genero?: string | null
  }
): Promise<RegisterResult> {
  return enrollPlayer(admin, {
    tournamentId: args.tournamentId,
    torneo: args.torneo,
    identity: { kind: 'registered', userId: args.userId },
    handicapAtRegistration: args.courseHandicap,
    genero: args.genero ?? null,
    enforceStatusGate: true,
  })
}
