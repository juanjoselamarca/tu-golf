/**
 * src/lib/data/ficha-de-la-tarjeta.ts
 *
 * Lecturas de «con qué ficha entra al historial la tarjeta de un jugador de ronda libre» (#1055). La regla (golf puro)
 * vive en `src/golf/ronda-libre/ficha-del-jugador.ts`; la elección entre fichas, en `fichaDelJugador`.
 *
 * Permisos (verificados en prod el 9-dic-2026): `courses` y `course_tees` tienen SELECT público (RLS `USING (true)`);
 * `profiles.genero` lo lee `authenticated` (GRANT por columna). Si una lectura falla igual, queda en Sentry
 * (`leerGeneroDelPerfil`, `courses.canchaCanonica`, `courses.fichaDelJugador`, `historial.ficha-del-jugador`).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { conPlazoCancelable } from '@/lib/red/con-timeout'
import { clienteConSenal } from '@/lib/red/cliente-con-senal'
import { normalizeGender } from '@/golf/courses/gender-variant'
import type { HoyoDelMatch } from '@/golf/ronda-libre/match-de-la-ronda'
import type { RatingsDelTee } from '@/golf/ronda-libre/tarjeta-historica'
import {
  nombreDeCanchaDeLaFicha, parMapDe, ratingsDelTeeVerificado,
} from '@/golf/ronda-libre/ficha-del-jugador'
import { fichaDelJugador } from '@/lib/data/courses'
import { resolverHoyosDeLaRonda } from '@/lib/data/course-holes'
import { catalogoPorHoyo } from '@/lib/data/ajuste-whs-fila'
import type { HoyoDeCatalogo } from '@/golf/courses/vueltas'
import { leerGeneroDelPerfil } from '@/lib/data/perfil'

/**
 * Plazo de TODAS las lecturas de la ficha del jugador. Es una mejora del dato, no un requisito para guardar: si la
 * base no contesta, la tarjeta se guarda con la ficha de la ronda (como antes) y no se come el plazo del guardado
 * (`PLAZO_GUARDAR_TARJETA_MS`).
 */
export const PLAZO_FICHA_DEL_JUGADOR_MS = 4_000

/** La ficha del jugador, distinta de la de la ronda, con todo lo que la tarjeta necesita de ella. */
export interface FichaDeLaTarjeta {
  courseId: string
  courseName: string
  ratings: RatingsDelTee
  /** Par y SI de cada hoyo de la ronda en esa ficha (tope WHS y estimados del match play). */
  hoyos: HoyoDelMatch[]
  parMap: Record<number, number>
}

export interface EntradaFichaDeLaTarjeta {
  ronda: { id: string; course_id?: string | null; course_name: string; recorridos?: string[] | null }
  /** Dueño de la fila del historial: su género (del perfil) elige la ficha. */
  userId: string
  /** Tee jugado (`teeDelJugador`). */
  tee: string
  /** Hoyos de la ronda en orden de juego. */
  hoyos: readonly number[]
}

/**
 * La ficha del género del dueño de la tarjeta, o null = se queda la de la ronda (sin género, ya es la suya, la
 * hermana no tiene el tee con ratings o no tiene par y SI de todos los hoyos). NUNCA lanza ni demora el guardado más de
 * `PLAZO_FICHA_DEL_JUGADOR_MS`: un error o un plazo vencido se reporta y devuelve null.
 */
export async function fichaDeLaTarjeta(supabase: SupabaseClient, entrada: EntradaFichaDeLaTarjeta): Promise<FichaDeLaTarjeta | null> {
  return (await generoYFichaDeLaTarjeta(supabase, entrada)).ficha
}

/**
 * `fichaDeLaTarjeta` más el género que leyó del perfil (null = sin género, o no se pudo leer). Con él, el guardado no
 * mide a una jugadora con el rating de varones cuando su carta no tiene ese tee (#1236, `fetchRatingsDelTee`).
 * `fichaFallo`: el género se leyó pero la búsqueda de su ficha falló o venció el plazo, así que no se sabe si su carta
 * tiene el tee (el guardado no debe concluir «sin rating»). `generoFallo`: el perfil mismo no se pudo leer (falla o
 * plazo): el género es desconocido, no «sin género». Mismas garantías: nunca lanza ni pasa del plazo.
 */
export async function generoYFichaDeLaTarjeta(
  supabase: SupabaseClient,
  entrada: EntradaFichaDeLaTarjeta,
): Promise<{ genero: 'M' | 'F' | null; ficha: FichaDeLaTarjeta | null; fichaFallo?: true; generoFallo?: true }> {
  if (!entrada.ronda.course_id) return { genero: null, ficha: null }
  // El género ya leído sobrevive a un plazo vencido o a una lectura de la ficha que falla.
  const leido: { perfil: boolean; genero: 'M' | 'F' | null } = { perfil: false, genero: null }
  try {
    // Plazo CANCELABLE: al vencer se abortan las lecturas en curso (no siguen ocupando la conexión del guardado).
    // Un solo reporte al vencer (este catch): las lecturas abortadas no se reportan cada una (`senal`).
    return await conPlazoCancelable(senal => resolver(clienteConSenal(supabase, senal), entrada, senal, leido), PLAZO_FICHA_DEL_JUGADOR_MS)
  } catch (e) {
    void captureError(e, { context: 'historial.ficha-del-jugador', level: 'warning', meta: { rondaId: entrada.ronda.id } })
    if (!leido.perfil) return { genero: null, ficha: null, generoFallo: true }
    return leido.genero ? { genero: leido.genero, ficha: null, fichaFallo: true } : { genero: null, ficha: null }
  }
}

async function resolver(
  supabase: SupabaseClient,
  entrada: EntradaFichaDeLaTarjeta,
  senal: AbortSignal,
  leido: { perfil: boolean; genero: 'M' | 'F' | null },
): Promise<{ genero: 'M' | 'F' | null; ficha: FichaDeLaTarjeta | null }> {
  const genero = normalizeGender(await leerGeneroDelPerfil(supabase, entrada.userId, { senal, lanzarSiFalla: true }))
  if (senal.aborted) throw new Error('plazo vencido')
  leido.perfil = true
  if (!genero) return { genero: null, ficha: null }
  leido.genero = genero
  return { genero, ficha: await fichaDelGenero(supabase, entrada, genero, senal) }
}

async function fichaDelGenero(
  supabase: SupabaseClient,
  { ronda, tee, hoyos }: EntradaFichaDeLaTarjeta,
  genero: 'M' | 'F',
  senal: AbortSignal,
): Promise<FichaDeLaTarjeta | null> {
  const propia = await fichaDelJugador(supabase, ronda.course_id, genero, tee, { senal, lanzarSiFalla: true })
  if (!propia || senal.aborted) return null
  // Una lectura que falla LANZA (y se reporta abajo): leída como «sin hoyos» quedaría en silencio.
  const { hoyos: catalogo } = await resolverHoyosDeLaRonda(supabase, propia.ficha.id, ronda.recorridos ?? null, { lanzarSiFalla: true })
  const hoyosDeLaFicha = hoyosDeLaFichaParaLaRonda(catalogo, hoyos)
  if (!hoyosDeLaFicha) return null
  return {
    courseId: propia.ficha.id,
    courseName: nombreDeCanchaDeLaFicha(ronda.course_name, propia.ficha.nombre),
    ratings: ratingsDelTeeVerificado(propia.tee, hoyos),
    hoyos: hoyosDeLaFicha,
    parMap: parMapDe(hoyosDeLaFicha),
  }
}

/**
 * Par y SI de cada hoyo de la ronda en la ficha del jugador, por la fuente única `catalogoPorHoyo` (la misma del tope
 * WHS de la fila). null si el catálogo es ambiguo o le falta el par o el SI de ALGÚN hoyo: entonces no se cambia de
 * ficha, porque la tarjeta quedaría con par o SI de dos cartas mezcladas.
 */
export function hoyosDeLaFichaParaLaRonda(catalogo: HoyoDeCatalogo[], hoyos: readonly number[]): HoyoDelMatch[] | null {
  const c = catalogoPorHoyo(catalogo, hoyos)
  if (!c) return null
  const out: HoyoDelMatch[] = []
  for (const numero of hoyos) {
    const par = c.pares[numero], si = c.si[numero]
    if (par == null || si == null) return null
    out.push({ numero, par, stroke_index: si })
  }
  return out
}
