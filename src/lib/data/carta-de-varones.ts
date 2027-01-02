/**
 * src/lib/data/carta-de-varones.ts: la ficha de varones con que se juega una carta de damas que solo publica el Rojo
 * (`laCartaDeVaronesSirve`). No lee nada si la carta ya tiene tees de varones.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { laCartaDeVaronesSirve, type CartaParaComparar } from '@/golf/courses/carta-de-varones'
import { fichaDelGenero } from '@/golf/courses/gender-variant'
import { sinTeesParaElGenero } from '@/golf/courses/tee-solo-damas'
import { canchaCanonica } from '@/lib/data/courses'

type FilaDeHoyo = { course_id: string; numero: number; par: number | null }

/** El id de la ficha de varones, o null si no hay, hay más de una o no es la misma cancha. Lanza si no se pudo leer. */
export async function leerCartaDeVarones(
  supabase: Pick<SupabaseClient, 'from'>,
  courseId: string,
  tees: CartaParaComparar['tees'],
): Promise<string | null> {
  if (!sinTeesParaElGenero(tees, 'M')) return null
  const leidas = await canchaCanonica(supabase, [courseId])
  // Null = la base falló: no es «no hay», y quien llama puede volver a leer.
  if (!leidas) throw new Error('No se pudo leer la cancha')
  const fichas = leidas.get(courseId)
  if (!fichas || fichas.redirigida || fichas.hermanaAmbigua) return null
  const varones = fichaDelGenero(fichas.canonica, fichas.hermana, 'M')
  if (varones.id === courseId) return null
  const [deVarones, hoyos] = await Promise.all([
    supabase.from('course_tees').select('nombre, genero, rating, slope').eq('course_id', varones.id),
    supabase.from('course_holes').select('course_id, numero, par').in('course_id', [courseId, varones.id]),
  ])
  const error = deVarones.error ?? hoyos.error
  if (error) throw error
  const hoyosDe = (id: string) => ((hoyos.data ?? []) as FilaDeHoyo[]).filter(h => h.course_id === id)
  return laCartaDeVaronesSirve(
    { parTotal: fichas.canonica.par_total, hoyos: hoyosDe(courseId), tees },
    { parTotal: varones.par_total, hoyos: hoyosDe(varones.id), tees: (deVarones.data ?? []) as CartaParaComparar['tees'] },
  ) ? varones.id : null
}
