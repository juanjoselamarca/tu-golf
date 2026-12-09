/**
 * Capa de datos de Mi Golf (rediseño 9-dic-2026) — UNA carga por request para las tres
 * pestañas (Resumen · Rondas · Torneos). Plan: PLAN-FLUJO-DATOS.md §4.
 *
 * - `cargarMiGolf()`: el usuario sale de `auth.getUser()` (nunca de un parámetro); envuelta en
 *   `cache()` de React, así las secciones que la piden en el mismo request comparten una
 *   sola carga. `cargarMiGolfCon(cliente, userId)` es solo para tests y uso interno.
 * - Un solo `Promise.all` con las lecturas; cada una es un BLOQUE fail-soft (`bloque()`):
 *   `{ ok: true, data }` o `{ ok: false }` con el error reportado a `captureError`
 *   ('mi-golf.<bloque>'). Un bloque que falla no tumba a los demás, y `ok: false` NUNCA se
 *   convierte en `[]`: error ≠ vacío (la vista dice "no pudimos cargar", no "aún no tienes").
 * - Sin lógica de golf: trae filas y las normaliza con las fuentes de siempre
 *   (`normalizarFilasDeHistorial`). Los números los arman los view-models
 *   (`src/lib/mi-golf/view-models.ts`), puros.
 *
 * RLS (revisado 9-dic-2026, pg_policies): `historical_rounds` también expone las rondas
 * `privacy = 'public'` de otros, `players`/`rondas_libres`/`ronda_libre_jugadores` son
 * legibles por todos → TODA lectura filtra por el usuario. `fedegolf_credentials` y
 * `profiles` (indice, indice_golfers, indice_golfers_updated_at, genero) los lee el propio
 * usuario autenticado. Cliente del request (RLS), nunca service_role.
 */
import { cache } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/utils/supabase/server'
import { captureError } from '@/lib/error-tracking'
import { OR_EXCLUDE_FEDEGOLF } from './historical-rounds-filters'
import { MAX_FILAS_POSTGREST } from './postgrest-limites'
import { COLUMNAS_RONDA_NORMALIZABLE, leerCatalogoDeCanchasOFallar, normalizarFilasDeHistorial } from './historial'
import { leerVinculoFedegolf, type VinculoFedegolf } from './perfil'
import { fetchTarjetasFedegolf, type TarjetaFedegolf } from './fedegolf-tarjetas'
import { ownedOrMemberFilter } from './tournaments/access'
import { fetchEventosDelOrganizador, fetchEventosDeLosTorneos } from './torneos-dos-formatos'
import type { EventoDeLaLista } from '@/golf/torneo/eventos-en-lista'

import type { Tournament } from '@/lib/mi-golf/types'
import type { RawStatsRound, RondaNormalizada } from '@/golf/stats/rondas-normalizadas'
import type { RondaParaSerie } from '@/golf/stats/serie-diferenciales'
import type { CourseCandidate } from '@/golf/courses/matching'
import { RONDA_EN_CURSO } from '@/golf/ronda-libre/estado-ronda'
import { anotaLaRonda, anotaSuFilaDesdeScore, filtroQuienAnota } from '@/golf/ronda-libre/permisos'
import type { HandicapOrigen } from '@/golf/ronda-libre/equipos-de-club'
import { INSCRITO_APROBADO_STATUS, jugadorFueraDelTorneo } from '@/golf/tournament-status'

// ─── Bloques fail-soft ────────────────────────────────────────────────────────

export type Bloque<T> = { ok: true; data: T } | { ok: false }

/**
 * Corre una lectura y la convierte en bloque: el dato, o `{ ok: false }` con el error
 * reportado (`mi-golf.<nombre>`). Nunca lanza.
 */
export async function bloque<T>(nombre: string, lectura: () => PromiseLike<T>, userId: string): Promise<Bloque<T>> {
  try {
    return { ok: true, data: await lectura() }
  } catch (error) {
    void captureError(error, { context: `mi-golf.${nombre}`, userId })
    return { ok: false }
  }
}

/** `{ data, error }` de PostgREST → el dato, o lanza el error (para que `bloque()` lo capture). */
async function filas<T>(consulta: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await consulta
  if (error) throw error
  return data as T
}

// ─── Tipos del resultado ──────────────────────────────────────────────────────

export interface PerfilMiGolf {
  /** `profiles.indice_golfers`: el índice que calcula Golfers+ con las rondas. */
  indiceGolfers: number | null
  /** `profiles.indice_golfers_updated_at`. */
  indiceGolfersActualizado: string | null
  genero: string | null
}

/** Una ronda del historial: normalizada (pares, bucket, motivo fuera de números) + lo de su cancha. */
export type RondaMiGolf = RondaNormalizada & {
  /** Tee jugado (`historical_rounds.tee_color`). */
  tee: string | null
  /** Id FedeGolf del club de su cancha (`courses.fedegolf_club_id`), para `clubOficial`. */
  clubIdFedegolf: number | null
  /** `historical_rounds.formato_juego` / `modo_juego`: la lista lo dice con `formatLabel` (Scramble, Match Play…). */
  formatoJuego: string | null
  modoJuego: string | null
}

export interface RondasMiGolf {
  /** Todas las rondas del usuario (sin tope), normalizadas, de la más reciente a la más vieja. */
  normalizadas: RondaMiGolf[]
  /** Las mismas filas con los campos de `isIndexEligible`: lo que leen la tendencia y el gráfico. */
  paraIndice: RondaParaSerie[]
}

/** Ronda libre en curso donde el usuario juega o que anota: candidata a la franja «en juego». */
export interface RondaEnJuegoFila {
  id: string
  codigo: string
  courseName: string
  fecha: string | null
  estado: string | null
  /** Anota la tarjeta en el scorer de grupo (`anotaLaRonda`). */
  anoto: boolean
  /** Anota SU fila desde `/score` (`anotaSuFilaDesdeScore`: ronda libre común sin `admin_mode`). */
  anotaSuFila: boolean
  /**
   * El torneo si la ronda es la tarjeta de un grupo de torneo (`tournament_groups.ronda_libre_id`, la escribe
   * `materializeGroupScorecard` con el `user_id` de cada inscrito): la franja la muestra como el torneo.
   */
  torneo: {
    slug: string
    nombre: string
    /** `tournaments.status`: si todavía acepta golpes (`tarjetasAnotablesDelEvento`). */
    status: string | null
    /**
     * El evento de dos formatos del torneo. Solo se lee si el usuario tiene tarjetas (las anote o no) en más de un
     * torneo (la franja decide con `tarjetaQueLeToca`); si no, o si no se pudo leer, null.
     */
    evento: { slug: string; nombre: string } | null
  } | null
  formatoJuego: string | null
  holes: number | null
  /** Id FedeGolf del club de la cancha de la ronda (`courses.fedegolf_club_id`). */
  clubIdFedegolf: number | null
}

/** Tarjeta FedeGolf con el club de su cancha resuelto contra el catálogo (para `clubOficial`). */
export type TarjetaFedegolfMiGolf = TarjetaFedegolf & { clubIdFedegolf: number | null }

/** Torneo donde el usuario está inscrito, con SU estado de inscripción (`players.status`). */
export type TorneoQueJuego = Tournament & { miInscripcion: string | null }

export interface DatosMiGolf {
  /** `data: null` = el usuario no tiene fila en `profiles` (cuenta nueva): estados vacíos, no error. */
  perfil: Bloque<PerfilMiGolf | null>
  fedegolf: Bloque<VinculoFedegolf>
  rondas: Bloque<RondasMiGolf>
  tarjetasFedegolf: Bloque<TarjetaFedegolfMiGolf[]>
  torneosQueJuego: Bloque<TorneoQueJuego[]>
  torneosQueOrganizo: Bloque<Tournament[]>
  /**
   * Los eventos de dos formatos que organiza (`fetchEventosDelOrganizador`): en «Organizas» sus dos torneos van juntos
   * en una fila. Esa lectura nunca falla (sin eventos = []): en el peor caso los torneos se listan sueltos.
   */
  eventosQueOrganizo: Bloque<EventoDeLaLista[]>
  /**
   * Rondas en curso donde juega o que anota, con su torneo si son tarjeta de grupo: dicen también si «Ir» del torneo en
   * juego lleva a su scorer (si esta lectura falla, a la vista en vivo; nunca al scorer).
   */
  rondasEnJuego: Bloque<RondaEnJuegoFila[]>
}

// ─── Lecturas ─────────────────────────────────────────────────────────────────

/** Rondas en curso candidatas por fuente (juego / anoto): un tope generoso, solo se muestra una. */
const MAX_RONDAS_EN_JUEGO = 20

const COLUMNAS_TORNEO = 'id, name, slug, status, date_start, date_end, courses(nombre, fedegolf_club_id)'
const COLUMNAS_RONDA_EN_JUEGO =
  'id, codigo, course_name, fecha, estado, admin_mode, admin_user_id, formato_juego, holes, courses!rondas_libres_course_id_fkey(fedegolf_club_id), ' +
  'tournament_groups!tournament_groups_ronda_libre_id_fkey(tournaments!tournament_groups_tournament_id_fkey(id, slug, name, status))'

/** Lo de historical_rounds que necesitan la normalización, el índice (`isIndexEligible`) y la vista. */
const COLUMNAS_RONDA_MI_GOLF =
  `${COLUMNAS_RONDA_NORMALIZABLE}, diferencial, slope_rating, course_rating, excluded_from_handicap, tee_color, modo_juego`

type FilaRonda = RawStatsRound & {
  diferencial: number | null
  slope_rating: number | null
  course_rating: number | null
  excluded_from_handicap: boolean | null
  tee_color: string | null
  modo_juego: string | null
}

type FilaRondaLibre = {
  id: string
  codigo: string
  course_name: string | null
  fecha: string | null
  estado: string | null
  admin_mode: boolean | null
  admin_user_id: string | null
  formato_juego: string | null
  holes: number | null
  courses: { fedegolf_club_id: number | null } | { fedegolf_club_id: number | null }[] | null
  tournament_groups?: Array<{ tournaments: TorneoEmbebido | TorneoEmbebido[] | null }> | null
  /** Solo en la lectura «donde juego» (`!inner` filtrado a mí): mi fila. */
  ronda_libre_jugadores?: Array<{ user_id: string | null }> | null
  /** Solo en la lectura «donde juego»: los equipos, para `unCelularPorEquipo`. */
  ronda_equipos?: Array<{ handicap_origen: HandicapOrigen | null }> | null
}

type TorneoEmbebido = { id: string | null; slug: string | null; name: string | null; status: string | null }

const unoODeLista = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)

/** El torneo de la tarjeta de grupo, si lo es (el primer grupo que la apunta; hay uno por tarjeta). */
function torneoDeLaFila(r: FilaRondaLibre): RondaEnJuegoFila['torneo'] {
  const t = unoODeLista(r.tournament_groups?.[0]?.tournaments)
  return t?.slug ? { slug: t.slug, nombre: t.name ?? '', status: t.status ?? null, evento: null } : null
}

/** El id del torneo de la tarjeta de grupo (solo para leer su evento). */
const idDelTorneoDeLaFila = (r: FilaRondaLibre): string | null => unoODeLista(r.tournament_groups?.[0]?.tournaments)?.id ?? null

/**
 * Quien tiene tarjetas (las anote o solo juegue en ellas) en más de un torneo (Ryder 1-9 y Padre-Hijo 10-18 del LB
 * Open): el evento de cada torneo, para que la franja lleve a la portada a elegir. Si no se puede leer, la franja sigue sin evento (nunca cae el bloque por esto).
 */
async function conEventos(supabase: SupabaseClient, filas: FilaRondaLibre[], rondas: RondaEnJuegoFila[]): Promise<RondaEnJuegoFila[]> {
  const idPorRonda = new Map(filas.map((f) => [f.id, idDelTorneoDeLaFila(f)]))
  const ids = [...new Set(rondas.filter((r) => r.torneo).map((r) => idPorRonda.get(r.id)).filter((id): id is string => !!id))]
  if (ids.length < 2) return rondas
  // Si la lectura falla, fetchEventosDeLosTorneos lo reporta y devuelve []: las tarjetas siguen sin evento.
  const eventos = new Map<string, { slug: string; nombre: string }>()
  for (const e of await fetchEventosDeLosTorneos(supabase, ids)) {
    for (const id of [e.torneo_primero, e.torneo_segundo]) if (id) eventos.set(id, { slug: e.slug, nombre: e.nombre })
  }
  return rondas.map((r) => {
    const evento = eventos.get(idPorRonda.get(r.id) ?? '') ?? null
    return r.torneo && evento ? { ...r, torneo: { ...r.torneo, evento } } : r
  })
}

async function leerPerfil(supabase: SupabaseClient, userId: string): Promise<PerfilMiGolf | null> {
  const p = await filas<{ indice_golfers: number | null; indice_golfers_updated_at: string | null; genero: string | null } | null>(
    supabase.from('profiles').select('indice_golfers, indice_golfers_updated_at, genero').eq('id', userId).maybeSingle(),
  )
  if (!p) return null
  return { indiceGolfers: p.indice_golfers ?? null, indiceGolfersActualizado: p.indice_golfers_updated_at ?? null, genero: p.genero ?? null }
}

/**
 * Todas las rondas propias (sin FedeGolf), en el orden de `fetchRondasNormalizadas`. Sin tope
 * de verdad: PostgREST corta cada respuesta en `MAX_FILAS_POSTGREST` (1000) sin avisar, así que
 * se pagina con `.range()` hasta una página incompleta. El orden termina en `id` (único), así
 * que las páginas no se pisan ni se saltan filas.
 */
async function leerFilasDeRondas(supabase: SupabaseClient, userId: string): Promise<FilaRonda[]> {
  const todas: FilaRonda[] = []
  for (let desde = 0; ; desde += MAX_FILAS_POSTGREST) {
    const pagina = await filas<FilaRonda[] | null>(
      supabase
        .from('historical_rounds')
        .select(COLUMNAS_RONDA_MI_GOLF)
        .eq('user_id', userId)
        .or(OR_EXCLUDE_FEDEGOLF)
        .order('played_at', { ascending: false })
        .order('created_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false })
        .range(desde, desde + MAX_FILAS_POSTGREST - 1),
    )
    todas.push(...(pagina ?? []))
    if ((pagina ?? []).length < MAX_FILAS_POSTGREST) return todas
  }
}

/**
 * Normaliza las filas contra el catálogo con la ficha del género del jugador. Sin perfil
 * (no se sabe el género) o sin hoyos, el bloque falla: nunca pares de una ficha adivinada.
 */
async function armarRondas(
  supabase: SupabaseClient,
  userId: string,
  filasP: Promise<FilaRonda[]>,
  perfilP: Promise<PerfilMiGolf | null>,
  catalogoP: Promise<CourseCandidate[]>,
): Promise<RondasMiGolf> {
  const [crudas, perfil, catalogo] = await Promise.all([filasP, perfilP, catalogoP])
  const normalizadas = await normalizarFilasDeHistorial(supabase, crudas, userId, Promise.resolve(catalogo), { genero: perfil?.genero ?? null })
  if (normalizadas == null) throw new Error('no se pudieron leer los hoyos de las canchas')
  const porId = new Map(crudas.map((f) => [f.id, f]))
  const clubPorCancha = new Map(catalogo.map((c) => [c.id, c.fedegolf_club_id ?? null]))
  return {
    normalizadas: normalizadas.map((r) => {
      const f = porId.get(r.id)
      return {
        ...r,
        tee: f?.tee_color ?? null,
        clubIdFedegolf: (f?.course_id ? clubPorCancha.get(f.course_id) : null) ?? null,
        formatoJuego: f?.formato_juego ?? null,
        modoJuego: f?.modo_juego ?? null,
      }
    }),
    paraIndice: crudas.map((f) => ({
      id: f.id,
      played_at: f.played_at,
      diferencial: f.diferencial,
      slope_rating: f.slope_rating,
      course_rating: f.course_rating,
      excluded_from_handicap: f.excluded_from_handicap,
      total_gross: f.total_gross,
      holes_played: f.holes_played,
    })),
  }
}

type FilaInscripcion = { status: string | null; tournaments: Tournament | Tournament[] | null }

/**
 * Torneos donde el usuario está inscrito, con su `players.status`. Fuera del torneo
 * (`jugadorFueraDelTorneo`: retirado, DQ…) no aparece en ninguna parte de Mi Golf. Si tiene
 * más de una fila en el mismo torneo, gana la aprobada (`INSCRITO_APROBADO_STATUS`).
 * Quien muestra "en juego", "próximo" o "terminados" exige `inscritoAprobado` (view-models).
 */
async function leerTorneosQueJuego(supabase: SupabaseClient, userId: string): Promise<TorneoQueJuego[]> {
  const f = await filas<FilaInscripcion[] | null>(
    supabase.from('players').select(`status, tournaments(${COLUMNAS_TORNEO})`).eq('user_id', userId).order('created_at', { ascending: false }),
  )
  const porTorneo = new Map<string, TorneoQueJuego>()
  for (const fila of f ?? []) {
    // RLS: el torneo embebido llega null si el usuario no puede verlo (borrador ajeno, etc.).
    const t = (Array.isArray(fila.tournaments) ? fila.tournaments[0] : fila.tournaments) ?? null
    if (!t || jugadorFueraDelTorneo(fila.status)) continue
    const previo = porTorneo.get(t.id)
    if (previo && previo.miInscripcion === INSCRITO_APROBADO_STATUS) continue
    porTorneo.set(t.id, { ...t, miInscripcion: fila.status ?? null })
  }
  // Un torneo con una fila aprobada y otra de retiro sigue (la aprobada manda); con solo filas
  // de retiro no entra. El orden de inserción conserva el orden de inscripción más reciente.
  return [...porTorneo.values()]
}

async function leerTorneosQueOrganizo(supabase: SupabaseClient, userId: string): Promise<Tournament[]> {
  const suyos = await ownedOrMemberFilter(supabase, userId, ['id'])
  const f = await filas<Tournament[] | null>(
    supabase.from('tournaments').select(`${COLUMNAS_TORNEO}, players(status)`).or(suyos).order('created_at', { ascending: false }),
  )
  return f ?? []
}

const aRondaEnJuego = (r: FilaRondaLibre, userId: string): RondaEnJuegoFila => ({
  id: r.id,
  codigo: r.codigo,
  courseName: r.course_name ?? '',
  fecha: r.fecha ?? null,
  estado: r.estado ?? null,
  anoto: anotaLaRonda(r, userId),
  anotaSuFila: anotaSuFilaDesdeScore(r, userId, r.ronda_equipos ?? []),
  torneo: torneoDeLaFila(r),
  formatoJuego: r.formato_juego ?? null,
  holes: r.holes ?? null,
  clubIdFedegolf: unoODeLista(r.courses)?.fedegolf_club_id ?? null,
})

/**
 * Rondas libres en curso del usuario: donde JUEGA (sea o no el creador) y las que ANOTA
 * aunque no juegue (tarjeta de grupo de torneo). Sin duplicados. `elegirEnJuego` decide.
 */
async function leerRondasEnJuego(supabase: SupabaseClient, userId: string): Promise<RondaEnJuegoFila[]> {
  const [juego, anoto] = await Promise.all([
    // Desde rondas_libres con el jugador embebido (!inner = solo donde juego): sin columnas de hándicap. Los equipos
    // dicen si se anota por celular de equipo (`anotaSuFilaDesdeScore`).
    filas<FilaRondaLibre[] | null>(
      supabase
        .from('rondas_libres')
        .select(`${COLUMNAS_RONDA_EN_JUEGO}, ronda_libre_jugadores!inner(user_id), ronda_equipos(handicap_origen)`)
        .eq('ronda_libre_jugadores.user_id', userId)
        .eq('estado', RONDA_EN_CURSO)
        .order('created_at', { ascending: false })
        .limit(MAX_RONDAS_EN_JUEGO),
    ),
    filas<FilaRondaLibre[] | null>(
      supabase
        .from('rondas_libres')
        .select(COLUMNAS_RONDA_EN_JUEGO)
        .match(filtroQuienAnota(userId))
        .eq('estado', RONDA_EN_CURSO)
        .order('created_at', { ascending: false })
        .limit(MAX_RONDAS_EN_JUEGO),
    ),
  ])
  const todas = [...(anoto ?? []), ...(juego ?? [])]
  const porId = new Map<string, RondaEnJuegoFila>()
  for (const r of todas) {
    if (!porId.has(r.id)) porId.set(r.id, aRondaEnJuego(r, userId))
  }
  return conEventos(supabase, todas, [...porId.values()])
}

/**
 * Las últimas tarjetas FedeGolf con el club de su cancha resuelto contra el catálogo ya
 * cargado. Sin catálogo el bloque falla (no se muestran tarjetas con el club adivinado).
 */
async function leerTarjetasConClub(
  supabase: SupabaseClient,
  userId: string,
  catalogoP: Promise<CourseCandidate[]>,
): Promise<TarjetaFedegolfMiGolf[]> {
  const [tarjetas, catalogo] = await Promise.all([fetchTarjetasFedegolf(supabase, userId), catalogoP])
  const clubPorCancha = new Map(catalogo.map((c) => [c.id, c.fedegolf_club_id ?? null]))
  return tarjetas.map((t) => ({ ...t, clubIdFedegolf: (t.course_id ? clubPorCancha.get(t.course_id) : null) ?? null }))
}

// ─── Carga ────────────────────────────────────────────────────────────────────

/**
 * Todo lo que pinta Mi Golf, con el cliente que se le pase (los tests inyectan uno falso).
 * Un `Promise.all`: las lecturas salen juntas; solo los hoyos de las canchas esperan a sus
 * filas (como siempre). `ahora` no se usa aquí: lo reciben los view-models.
 */
export async function cargarMiGolfCon(supabase: SupabaseClient, userId: string): Promise<DatosMiGolf> {
  const perfilP = leerPerfil(supabase, userId)
  const filasP = leerFilasDeRondas(supabase, userId)
  const catalogoP = leerCatalogoDeCanchasOFallar(supabase)
  // Las promesas compartidas se consumen también dentro de otros bloques; esto evita un
  // "unhandled rejection" si su propio bloque ya las reportó.
  perfilP.catch(() => {})
  filasP.catch(() => {})
  catalogoP.catch(() => {})

  const [perfil, fedegolf, rondas, tarjetasFedegolf, torneosQueJuego, torneosQueOrganizo, eventosQueOrganizo, rondasEnJuego] = await Promise.all([
    bloque('perfil', () => perfilP, userId),
    bloque('fedegolf', () => leerVinculoFedegolf(supabase, userId), userId),
    bloque('rondas', () => armarRondas(supabase, userId, filasP, perfilP, catalogoP), userId),
    bloque('tarjetas-fedegolf', () => leerTarjetasConClub(supabase, userId, catalogoP), userId),
    bloque('torneos-que-juego', () => leerTorneosQueJuego(supabase, userId), userId),
    bloque('torneos-que-organizo', () => leerTorneosQueOrganizo(supabase, userId), userId),
    bloque('eventos-que-organizo', () => fetchEventosDelOrganizador(supabase, userId), userId),
    bloque('rondas-en-juego', () => leerRondasEnJuego(supabase, userId), userId),
  ])
  return { perfil, fedegolf, rondas, tarjetasFedegolf, torneosQueJuego, torneosQueOrganizo, eventosQueOrganizo, rondasEnJuego }
}

/**
 * Mi Golf del usuario de la sesión, una vez por request (`cache`). El usuario sale de
 * `auth.getUser()` (verificado contra Supabase), nunca de un parámetro: no se puede pedir
 * el Mi Golf de otro. `null` = sin sesión (la página redirige al login).
 */
export const cargarMiGolf = cache(async (): Promise<DatosMiGolf | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) return null
  return cargarMiGolfCon(supabase, data.user.id)
})
