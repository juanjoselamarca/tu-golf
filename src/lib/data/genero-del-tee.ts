/**
 * Género de los tees de una ficha (#1236): ¿el rating de un tee depende del género de quien lo juega? Lecturas que
 * LANZAN si fallan («no pude leer» no es «no hay rating»). Lo usan el guardado de la ronda libre y la edición.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { colorSoloDelOtroGenero, teesDelColor, type TeeRow } from '@/golf/courses/tee-resolver'
import { lanzarSiLecturaFallo } from '@/lib/red/lectura-fallida'

type Client = Pick<SupabaseClient, 'from'>

/**
 * ¿El tee, en esta ficha, solo tiene rating del otro género? (#1236). Entonces esa ficha no mide al jugador: sin
 * rating de su género no hay diferencial. LANZA si la lectura falla.
 */
export async function teeSoloDelOtroGenero(supabase: Client, courseId: string, tee: string, genero: 'M' | 'F'): Promise<boolean> {
  return colorSoloDelOtroGenero(await filasDelColor(supabase, courseId, tee), genero)
}

/** ¿El rating de este tee depende del género? (solo lo tiene uno de los dos). Sin saber el género, no se puede medir. */
export async function elGeneroDecideElRating(supabase: Client, courseId: string, tee: string): Promise<boolean> {
  const filas = await filasDelColor(supabase, courseId, tee)
  return colorSoloDelOtroGenero(filas, 'M') || colorSoloDelOtroGenero(filas, 'F')
}

async function filasDelColor(supabase: Client, courseId: string, tee: string): Promise<TeeRow[]> {
  const { data, error } = await supabase.from('course_tees').select('nombre, genero').eq('course_id', courseId)
  lanzarSiLecturaFallo(error, 'el género de los tees')
  return teesDelColor(Array.isArray(data) ? (data as TeeRow[]) : [], tee)
}
