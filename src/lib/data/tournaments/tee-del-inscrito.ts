/**
 * ¿El tee elegido para un inscrito es de la cancha del torneo? Fuente única del PATCH de tee del panel y de las dos
 * altas de invitado (players y guest-join). Vale el de la carta del torneo o el de su variante de género (LB-24:
 * FedeGolf publica DAMAS y VARONES como cartas hermanas; «rojo · Damas» es un tee válido del torneo).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { contextoTeesDelTorneo } from './tabla-si-del-match'

export type ValidacionDeTee = 'ok' | 'no_existe' | 'otra_cancha'

export const MENSAJE_TEE_AJENO = 'Ese tee no es de la cancha del torneo. Elige otro.'

/** Un error de lectura LANZA: «no pude preguntar» no es «tee ajeno». */
export async function validarTeeDelTorneo(
  svc: Pick<SupabaseClient, 'from'>,
  courseId: string | null,
  teeId: unknown,
): Promise<ValidacionDeTee> {
  const id = z.string().uuid().safeParse(teeId)
  if (!id.success) return 'no_existe'
  const { data, error } = await svc.from('course_tees').select('course_id').eq('id', id.data).maybeSingle()
  if (error) throw error
  if (!data) return 'no_existe'
  if ((data as { course_id: string }).course_id === courseId) return 'ok'
  return (await contextoTeesDelTorneo(svc, courseId, null)).cartaPorTee.has(id.data) ? 'ok' : 'otra_cancha'
}
