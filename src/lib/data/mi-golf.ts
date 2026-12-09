/**
 * Capa de datos de Mi Golf (rediseño 9-dic-2026) — UNA carga por request para las tres
 * pestañas (Resumen · Rondas · Torneos). Plan: PLAN-FLUJO-DATOS.md §4.
 *
 * - `cargarMiGolf(userId)`: envuelta en `cache()` de React, así las secciones que la piden
 *   en el mismo request comparten una sola carga.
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
import { COLUMNAS_RONDA_NORMALIZABLE, leerCatalogoDeCanchas, normalizarFilasDeHistorial } from './historial'
import { leerVinculoFedegolf, type VinculoFedegolf } from './perfil'
import { fetchTarjetasFedegolf, type TarjetaFedegolf } from './fedegolf-tarjetas'
import { ownedOrMemberFilter } from './tournaments/access'
import type { Tournament } from '@/lib/mi-golf/types'
import type { RawStatsRound, RondaNormalizada } from '@/golf/stats/rondas-normalizadas'
import type { RondaParaSerie } from '@/golf/stats/serie-diferenciales'
import type { CourseCandidate } from '@/golf/courses/matching'
import { RONDA_EN_CURSO } from '@/golf/ronda-libre/estado-ronda'
import { anotaLaRonda, filtroQuienAnota } from '@/golf/ronda-libre/permisos'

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
  /** Diferencial guardado de la ronda (null si no tiene). */
  diferencial: number | null
  /** Id FedeGolf del club de su cancha (`courses.fedegolf_club_id`), para `clubOficial`. */
  clubIdFedegolf: number | null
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
  anoto: boolean
  formatoJuego: string | null
  holes: number | null
}

export interface DatosMiGolf {
  perfil: Bloque<PerfilMiGolf>
  fedegolf: Bloque<VinculoFedegolf>
  rondas: Bloque<RondasMiGolf>
  tarjetasFedegolf: Bloque<TarjetaFedegolf[]>
  torneosQueJuego: Bloque<Tournament[]>
  torneosQueOrganizo: Bloque<Tournament[]>
  rondasEnJuego: Bloque<RondaEnJuegoFila[]>
}

// ─── Lecturas ─────────────────────────────────────────────────────────────────

/** Rondas en curso candidatas por fuente (juego / anoto): un tope generoso, solo se muestra una. */
const MAX_RONDAS_EN_JUEGO = 20

const COLUMNAS_TORNEO = 'id, name, slug, status, date_start, date_end, courses(nombre)'
const COLUMNAS_RONDA_EN_JUEGO = 'id, codigo, course_name, fecha, estado, admin_mode, admin_user_id, formato_juego, holes'

/** Lo de historical_rounds que necesitan la normalización, el índice (`isIndexEligible`) y la vista. */
const COLUMNAS_RONDA_MI_GOLF =
  `${COLUMNAS_RONDA_NORMALIZABLE}, diferencial, slope_rating, course_rating, excluded_from_handicap, tee_color`

type FilaRonda = RawStatsRound & {
  diferencial: number | null
  slope_rating: number | null
  course_rating: number | null
  excluded_from_handicap: boolean | null
  tee_color: string | null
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
}

async function leerPerfil(supabase: SupabaseClient, userId: string): Promise<PerfilMiGolf> {
  const p = await filas<{ indice_golfers: number | null; indice_golfers_updated_at: string | null; genero: string | null } | null>(
    supabase.from('profiles').select('indice_golfers, indice_golfers_updated_at, genero').eq('id', userId).maybeSingle(),
  )
  if (!p) throw new Error('perfil no encontrado')
  return { indiceGolfers: p.indice_golfers ?? null, indiceGolfersActualizado: p.indice_golfers_updated_at ?? null, genero: p.genero ?? null }
}

/** Todas las rondas propias (sin FedeGolf, sin tope de 50), en el orden de `fetchRondasNormalizadas`. */
function leerFilasDeRondas(supabase: SupabaseClient, userId: string): Promise<FilaRonda[]> {
  return filas<FilaRonda[] | null>(
    supabase
      .from('historical_rounds')
      .select(COLUMNAS_RONDA_MI_GOLF)
      .eq('user_id', userId)
      .or(OR_EXCLUDE_FEDEGOLF)
      .order('played_at', { ascending: false })
      .order('created_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: false }),
  ).then((f) => f ?? [])
}

/**
 * Normaliza las filas contra el catálogo con la ficha del género del jugador. Sin perfil
 * (no se sabe el género) o sin hoyos, el bloque falla: nunca pares de una ficha adivinada.
 */
async function armarRondas(
  supabase: SupabaseClient,
  userId: string,
  filasP: Promise<FilaRonda[]>,
  perfilP: Promise<PerfilMiGolf>,
  catalogoP: Promise<CourseCandidate[]>,
): Promise<RondasMiGolf> {
  const [crudas, perfil, catalogo] = await Promise.all([filasP, perfilP, catalogoP])
  const normalizadas = await normalizarFilasDeHistorial(supabase, crudas, userId, Promise.resolve(catalogo), { genero: perfil.genero })
  if (normalizadas == null) throw new Error('no se pudieron leer los hoyos de las canchas')
  const porId = new Map(crudas.map((f) => [f.id, f]))
  const clubPorCancha = new Map(catalogo.map((c) => [c.id, c.fedegolf_club_id ?? null]))
  return {
    normalizadas: normalizadas.map((r) => {
      const f = porId.get(r.id)
      return {
        ...r,
        tee: f?.tee_color ?? null,
        diferencial: f?.diferencial ?? null,
        clubIdFedegolf: (f?.course_id ? clubPorCancha.get(f.course_id) : null) ?? null,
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

const torneoDeLaFila = (fila: unknown): Tournament | null =>
  ((fila as { tournaments: Tournament | Tournament[] | null }).tournaments ?? null) as Tournament | null

async function leerTorneosQueJuego(supabase: SupabaseClient, userId: string): Promise<Tournament[]> {
  const f = await filas<unknown[] | null>(
    supabase.from('players').select(`tournaments(${COLUMNAS_TORNEO})`).eq('user_id', userId).order('created_at', { ascending: false }),
  )
  // RLS: el torneo embebido llega null si el usuario no puede verlo (borrador ajeno, etc.).
  const vistos = new Set<string>()
  return (f ?? []).map(torneoDeLaFila).filter((t): t is Tournament => {
    if (!t || vistos.has(t.id)) return false
    vistos.add(t.id)
    return true
  })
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
  formatoJuego: r.formato_juego ?? null,
  holes: r.holes ?? null,
})

/**
 * Rondas libres en curso del usuario: donde JUEGA (sea o no el creador) y las que ANOTA
 * aunque no juegue (tarjeta de grupo de torneo). Sin duplicados. `elegirEnJuego` decide.
 */
async function leerRondasEnJuego(supabase: SupabaseClient, userId: string): Promise<RondaEnJuegoFila[]> {
  const [juego, anoto] = await Promise.all([
    filas<Array<{ rondas_libres: FilaRondaLibre | FilaRondaLibre[] | null }> | null>(
      supabase
        .from('ronda_libre_jugadores')
        .select(`rondas_libres!inner(${COLUMNAS_RONDA_EN_JUEGO})`)
        .eq('user_id', userId)
        .eq('rondas_libres.estado', RONDA_EN_CURSO)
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
  const porId = new Map<string, RondaEnJuegoFila>()
  const deJuego = (juego ?? []).flatMap((j) => (Array.isArray(j.rondas_libres) ? j.rondas_libres : j.rondas_libres ? [j.rondas_libres] : []))
  for (const r of [...(anoto ?? []), ...deJuego]) {
    if (!porId.has(r.id)) porId.set(r.id, aRondaEnJuego(r, userId))
  }
  return [...porId.values()]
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
  const catalogoP = leerCatalogoDeCanchas(supabase)
  // Las promesas compartidas se consumen también dentro de `armarRondas`; esto evita un
  // "unhandled rejection" si su propio bloque ya las reportó.
  perfilP.catch(() => {})
  filasP.catch(() => {})

  const [perfil, fedegolf, rondas, tarjetasFedegolf, torneosQueJuego, torneosQueOrganizo, rondasEnJuego] = await Promise.all([
    bloque('perfil', () => perfilP, userId),
    bloque('fedegolf', () => leerVinculoFedegolf(supabase, userId), userId),
    bloque('rondas', () => armarRondas(supabase, userId, filasP, perfilP, catalogoP), userId),
    bloque('tarjetas-fedegolf', () => fetchTarjetasFedegolf(supabase, userId), userId),
    bloque('torneos-que-juego', () => leerTorneosQueJuego(supabase, userId), userId),
    bloque('torneos-que-organizo', () => leerTorneosQueOrganizo(supabase, userId), userId),
    bloque('rondas-en-juego', () => leerRondasEnJuego(supabase, userId), userId),
  ])
  return { perfil, fedegolf, rondas, tarjetasFedegolf, torneosQueJuego, torneosQueOrganizo, rondasEnJuego }
}

/** La carga de Mi Golf del request (memoizada con `cache()`: una sola por request). */
export const cargarMiGolf = cache(async (userId: string): Promise<DatosMiGolf> => {
  const supabase = await createClient()
  return cargarMiGolfCon(supabase, userId)
})
