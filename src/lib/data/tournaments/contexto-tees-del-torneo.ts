/**
 * src/lib/data/tournaments/contexto-tees-del-torneo.ts
 *
 * Lectura de los tees con que nace cada fila de la tarjeta de un grupo de torneo (LB-24): los de la carta del torneo y
 * los de su variante de género. Sin dependencias de servidor: la usan el inicio del torneo y el panel del organizador
 * (el HCP de juego del match, `hcpDeJuegoDeLosInscritos`).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { COURSE_TEE_COLUMNS, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { ContextoTeesDelTorneo } from '@/golf/ronda-libre/tee-de-la-tarjeta-de-torneo'
import { getSiblingVariantTees, COURSE_VARIANT_COLUMNS } from '@/lib/data/course-tees'

/** Lectura que no pudo hacerse: el caller decide (el inicio no pone el torneo en juego; el resto lo registra). */
export class LecturaDeTeesFallida extends Error {}

/**
 * Tees de la carta del torneo y de su variante de género, con la carta de cada uno. Un error LANZA: la fila de la
 * tarjeta no puede nacer con un tee adivinado.
 */
export async function contextoTeesDelTorneo(
  svc: Pick<SupabaseClient, 'from'>,
  courseId: string | null,
  teesDelTorneo: string | null,
): Promise<ContextoTeesDelTorneo> {
  if (!courseId) return { teesDelTorneo, courseTees: [], cartaPorTee: new Map() }
  const [{ data: course, error: cErr }, { data: propios, error: tErr }] = await Promise.all([
    svc.from('courses').select(COURSE_VARIANT_COLUMNS).eq('id', courseId).maybeSingle(),
    svc.from('course_tees').select(COURSE_TEE_COLUMNS).eq('course_id', courseId).order('nombre'),
  ])
  if (cErr || tErr) throw new LecturaDeTeesFallida(`tees del torneo: ${(cErr ?? tErr)?.message}`)
  const own = (propios ?? []) as unknown as CourseTeeRow[]
  const hermanos = course ? await getSiblingVariantTees(svc, course as never) : []
  const cartaPorTee = new Map<string, string>(own.map((t) => [t.id, courseId]))
  if (hermanos.length > 0) {
    const { data: cartas, error } = await svc.from('course_tees').select('id, course_id').in('id', hermanos.map((t) => t.id))
    if (error) throw new LecturaDeTeesFallida(`carta de los tees hermanos: ${error.message}`)
    for (const c of (cartas ?? []) as Array<{ id: string; course_id: string }>) cartaPorTee.set(c.id, c.course_id)
  }
  return { teesDelTorneo, courseTees: [...own, ...hermanos], cartaPorTee }
}
