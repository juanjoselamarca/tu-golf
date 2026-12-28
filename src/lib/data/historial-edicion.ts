// ─── Capa de datos — corregir los golpes de una ronda del historial ─────────
//
// Antes `useRoundActions.saveEdit` hacía el UPDATE desde el hook (supabase.from
// en src/app) y sólo escribía `scores` + `total_gross`: el `diferencial` quedaba
// el de antes y `calcular_indice_golfers` (que promedia esa columna) recalculaba
// el índice con el número viejo. Corregir una tarjeta no movía el índice.
//
// Ahora, en un solo lugar: hoyos jugados, total, diferencial con la MISMA regla
// que el guardado (`diferencialRecalculado` → `diferencialDeTarjeta`: bola
// compartida y WHS 2.2) y ratings resueltos igual que al guardar la tarjeta
// (`fetchRatingsDelTee`: tee de la fila + rating de la mitad de 9). Un hoyo corregido deja de ser "estimado" (sale de `metadata.estimados`):
// el jugador anotó su score real. El diferencial sale del Adjusted Gross Score
// (WHS 3.1, `grossAjustadoDeFila`, #545), que se guarda en `adjusted_gross`.

import type { SupabaseClient } from '@supabase/supabase-js'
import { hoyosDesdeElUno } from '@/golf/core/hoyos-jugados'
import { fetchRatingsDelTee } from './ronda-libre-finalizar'
import { teeSoloDelOtroGenero } from './genero-del-tee'
import { fichaDelJugador } from './courses'
import { ratingsDelTeeVerificado } from '@/golf/ronda-libre/ficha-del-jugador'
import { leerGeneroDelPerfil } from './perfil'
import { normalizeGender } from '@/golf/courses/gender-variant'
import { diferencialRecalculado } from './recompute-tee-rounds'
import { IMPORT_SOURCE_FEDEGOLF } from './historical-rounds-filters'
import { fetchIndiceParaTope, grossAjustadoDeFila, metadataConAjusteWHS, ratingsGuardadosDeLaFila, type RatingsResueltos } from './ajuste-whs-fila'

type Estimado = { hoyo: number; motivo: string }

interface FilaParaEditar {
  user_id: string
  played_at: string
  created_at: string | null
  import_source: string | null
  course_id: string | null
  tee_color: string | null
  slope_rating: number | null
  course_rating: number | null
  formato_juego: string | null
  scores: (number | null)[] | null
  par_per_hole: unknown
  metadata: { hoyos?: number[]; estimados?: Estimado[] } & Record<string, unknown> | null
}

/**
 * Estimados que siguen siéndolo: los hoyos cuyo score NO cambió. `scores` es
 * posicional por número de hoyo; `metadata.hoyos` dice el número real de cada
 * posición (una ronda de 9 desde el 10 guarda 10..18 en las posiciones 0..8).
 */
export function estimadosTrasEditar(
  estimados: readonly Estimado[] | null | undefined,
  hoyos: readonly number[] | null | undefined,
  antes: readonly (number | null)[],
  despues: readonly (number | null)[],
): Estimado[] {
  if (!estimados?.length) return []
  const numeroDe = (i: number) => hoyos?.[i] ?? i + 1
  const cambiados = new Set<number>()
  const n = Math.max(antes.length, despues.length)
  for (let i = 0; i < n; i++) if ((antes[i] ?? null) !== (despues[i] ?? null)) cambiados.add(numeroDe(i))
  return estimados.filter(e => !cambiados.has(e.hoyo))
}

/** ¿Se pueden corregir los golpes de esta ronda? Las de FedeGolf (oficiales, sin golpes por hoyo) no. */
export function esRondaEditable(r: { import_source?: string | null }): boolean {
  return r.import_source !== IMPORT_SOURCE_FEDEGOLF
}

export type ResultadoEdicion =
  | { ok: true; scores: (number | null)[]; total_gross: number | null; holes_played: number; diferencial: number | null; adjusted_gross: number | null; metadata: FilaParaEditar['metadata'] }
  | { ok: false; reason: 'error' | 'noop'; error?: unknown }

/**
 * Guarda los golpes corregidos de una ronda propia y recalcula su diferencial. No
 * recalcula el índice: eso lo hace el que llama (`calcular_indice_golfers`).
 */
export async function actualizarScoresDeRonda(
  supabase: SupabaseClient,
  input: { id: string; scores: (number | null)[] },
): Promise<ResultadoEdicion> {
  const { data: fila, error: errLectura } = await supabase
    .from('historical_rounds')
    .select('user_id, played_at, created_at, import_source, course_id, tee_color, slope_rating, course_rating, formato_juego, scores, par_per_hole, metadata')
    .eq('id', input.id)
    .single()
  if (errLectura || !fila) return { ok: false, reason: errLectura ? 'error' : 'noop', error: errLectura }
  const f = fila as FilaParaEditar
  // Tarjeta oficial de FedeGolf: no trae golpes por hoyo y su diferencial es el oficial;
  // recalcularlo desde casillas tipeadas lo pisaría con uno inventado.
  if (!esRondaEditable(f)) return { ok: false, reason: 'error', error: new Error('ronda importada de FedeGolf: no se edita') }
  // Una ronda de 9 no puede pasar a 10+ hoyos porque se tipeó una casilla de más.
  const scores = f.metadata?.hoyos ? input.scores.slice(0, f.metadata.hoyos.length) : input.scores

  const jugados = scores.filter((s): s is number => s != null && s >= 1)
  const total = jugados.reduce((a, b) => a + b, 0)
  const totalGross = total > 0 ? total : null
  const estimados = estimadosTrasEditar(f.metadata?.estimados, f.metadata?.hoyos, f.scores ?? [], scores)
  const metadataBase = f.metadata ? { ...f.metadata, estimados } : f.metadata
  if (metadataBase && estimados.length === 0) delete (metadataBase as { estimados?: unknown }).estimados

  // Ratings: los del tee (con el rating de la mitad de 9 hoyos), como al guardar; si
  // no se resuelven, los guardados en la fila (con el de 9 si quedó en `metadata.ratings_9h`).
  let resolved: RatingsResueltos | null = null
  // El tee solo tiene rating del otro género del dueño (#1236): sin rating de su género no hay diferencial, y tampoco
  // se cae a los guardados (en una fila de antes del arreglo, esos son los del otro género).
  let sinRatingDeSuGenero = false
  if (f.course_id && f.tee_color) {
    const hoyos = f.metadata?.hoyos ?? hoyosDesdeElUno(scores.length)
    // Una lectura fallida (perfil, género de los tees o ratings) cae a los ratings guardados en la fila, como siempre;
    // salvo con su género ya leído y el tee del otro género (o sin poder saberlo): entonces es un error reintentable.
    let generoConocido = false
    let generoDelTeeLeido = false
    try {
      const genero = normalizeGender(await leerGeneroDelPerfil(supabase, f.user_id, { lanzarSiFalla: true }))
      generoConocido = genero != null
      sinRatingDeSuGenero = genero != null && await teeSoloDelOtroGenero(supabase, f.course_id, f.tee_color, genero)
      generoDelTeeLeido = true
      if (sinRatingDeSuGenero && genero) {
        // Como al guardar: antes de concluir «sin rating», el tee en la carta de su género (filas de antes de #1055).
        const suya = await fichaDelJugador(supabase, f.course_id, genero, f.tee_color, { lanzarSiFalla: true })
        if (suya) {
          const r = ratingsDelTeeVerificado(suya.tee, hoyos)
          resolved = { cr: Number(r.cr), slope: Number(r.slope), nineHoleRatings: r.nineHole }
        }
      } else {
        const r = await fetchRatingsDelTee(supabase, f.course_id, f.tee_color, hoyos)
        if (r.cr && r.slope) resolved = { cr: Number(r.cr), slope: Number(r.slope), nineHoleRatings: r.nineHole }
      }
    } catch (e) {
      // Con su género leído, no saber si el tee es del otro (o saberlo y no poder leer su carta) es un error
      // reintentable: los guardados podrían ser los del otro género (#1236).
      if (sinRatingDeSuGenero || (generoConocido && !generoDelTeeLeido)) return { ok: false, reason: 'error', error: e }
    }
  }
  if (!resolved && !sinRatingDeSuGenero) resolved = ratingsGuardadosDeLaFila(f)

  // Adjusted Gross Score (WHS 3.1) de la tarjeta corregida; null sin golpes por hoyo.
  const ajuste = await grossAjustadoDeFila(
    supabase,
    { ...f, scores, metadata: metadataBase, holes_played: jugados.length },
    // Con ratings del diferencial (del tee o los guardados), el CH sale de ELLOS: tope y
    // diferencial siempre de los mismos ratings. Sin ratings, se reutiliza el CH guardado.
    { indice: () => fetchIndiceParaTope(supabase, f.user_id, { playedAt: f.played_at, guardadaEn: f.created_at }), reusarCourseHcp: true, ratings: resolved ?? undefined },
  )
  const adjusted_gross = ajuste?.grossAjustado ?? null
  const metadata = metadataConAjusteWHS(metadataBase, ajuste) as FilaParaEditar['metadata']

  const diferencial = resolved
    ? diferencialRecalculado({ total_gross: totalGross, adjusted_gross, holes_played: jugados.length, formato_juego: f.formato_juego, scores, metadata }, resolved)
    : null

  const { data, error } = await supabase
    .from('historical_rounds')
    .update({ scores, total_gross: totalGross, adjusted_gross, holes_played: jugados.length, diferencial, metadata })
    .eq('id', input.id)
    .select('id')
  if (error || !data || data.length === 0) return { ok: false, reason: error ? 'error' : 'noop', error }
  return { ok: true, scores, total_gross: totalGross, holes_played: jugados.length, diferencial, adjusted_gross, metadata }
}

/* ── Las demás mutaciones del historial (antes, supabase.from en el hook) ──── */

/** Filas afectadas (`.select('id')`): 0 = RLS la filtró o ya no existía. */
export interface ResultadoMutacion { filas: number; error: unknown | null }

async function filas(q: PromiseLike<{ data: unknown[] | null; error: unknown | null }>): Promise<ResultadoMutacion> {
  const { data, error } = await q
  return { filas: data?.length ?? 0, error: error ?? null }
}

export function borrarRonda(supabase: SupabaseClient, id: string): Promise<ResultadoMutacion> {
  return filas(supabase.from('historical_rounds').delete().eq('id', id).select('id'))
}

/**
 * ¿Sigue la ronda en la base? `null` si no se pudo saber. Distingue un borrado de 0 filas
 * porque ya no estaba (se borró antes y la pantalla mostraba una lista vieja) de uno que RLS frenó.
 */
export async function existeRonda(supabase: SupabaseClient, id: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('historical_rounds').select('id').eq('id', id).maybeSingle()
  if (error) return null
  return data != null
}

export function marcarExcluidaDelIndice(supabase: SupabaseClient, id: string, excluida: boolean): Promise<ResultadoMutacion> {
  return filas(supabase.from('historical_rounds').update({ excluded_from_handicap: excluida }).eq('id', id).select('id'))
}

/** Borra TODAS las rondas de `userId` (filtro explícito además de RLS: jamás filas ajenas). */
export function borrarTodasLasRondas(supabase: SupabaseClient, userId: string): Promise<ResultadoMutacion> {
  return filas(supabase.from('historical_rounds').delete().eq('user_id', userId).select('id'))
}

/** Recalcula el índice y lo devuelve (`null` si < 3 rondas válidas); `error` si la RPC falló. */
export async function recalcularYLeerIndice(supabase: SupabaseClient, userId: string): Promise<{ indice: number | null; error: unknown | null }> {
  const { data, error } = await supabase.rpc('calcular_indice_golfers', { p_user_id: userId })
  return { indice: typeof data === 'number' ? data : null, error: error ?? null }
}
