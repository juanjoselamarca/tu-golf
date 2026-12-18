/**
 * ¿El tee elegido para un inscrito es de la cancha del torneo? Fuente única del PATCH de tee del panel y de las dos
 * altas de invitado (players y guest-join). Vale el de la carta del torneo o el de su variante de género (LB-24:
 * FedeGolf publica DAMAS y VARONES como cartas hermanas; «rojo · Damas» es un tee válido del torneo).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { contextoTeesDelTorneo } from './tabla-si-del-match'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { canchaDeLosTeesDelTorneo } from '@/golf/tournament-rounds'
import { elTeeDecideElHcp, faltaElTeeDelHcp, type InscritoConTee } from '@/golf/courses/jugadores-sin-tee'
import { teeConRatings } from '@/golf/courses/resolve-player-tee'

export type ValidacionDeTee = 'ok' | 'no_existe' | 'otra_cancha' | 'sin_rating'

export const MENSAJE_TEE_AJENO = 'Ese tee no es de la cancha del torneo. Elige otro.'

/** Un tee sin rating o slope no da HCP: los selectores no lo ofrecen (`teeConRatings`) y el servidor tampoco lo guarda. */
export const MENSAJE_TEE_SIN_RATING = 'Ese tee no tiene rating ni slope. Elige otro.'

/** El mensaje en español de un tee que no se guarda (nunca 'ok'). */
export const mensajeDeTeeInvalido = (v: Exclude<ValidacionDeTee, 'ok'>) => (v === 'sin_rating' ? MENSAJE_TEE_SIN_RATING : MENSAJE_TEE_AJENO)

/**
 * Un error de lectura LANZA: «no pude preguntar» no es «tee ajeno». La cancha es la de los tees del torneo
 * (`canchaDeLosTeesDelTorneo`, la misma del gate de inicio): el caller pasa el torneo, nunca un course_id suelto.
 * Un tee del torneo sin rating o slope es 'sin_rating' (el mismo predicado de los selectores, `teeConRatings`).
 */
export async function validarTeeDelTorneo(
  svc: Pick<SupabaseClient, 'from'>,
  torneo: { course_id: string | null },
  teeId: unknown,
): Promise<ValidacionDeTee> {
  const courseId = canchaDeLosTeesDelTorneo(torneo)
  const id = z.string().uuid().safeParse(teeId)
  if (!id.success) return 'no_existe'
  const { data, error } = await svc.from('course_tees').select('course_id, rating, slope').eq('id', id.data).maybeSingle()
  if (error) throw error
  if (!data) return 'no_existe'
  const tee = data as { course_id: string; rating: number | null; slope: number | null }
  const delTorneo = tee.course_id === courseId || (await contextoTeesDelTorneo(svc, courseId, null)).cartaPorTee.has(id.data)
  if (!delTorneo) return 'otra_cancha'
  return teeConRatings(tee) ? 'ok' : 'sin_rating'
}

/** El PATCH no quita el tee si eso deja al jugador sin HCP (409 con este texto, que el panel muestra en su fila). */
export const MENSAJE_QUITAR_TEE_SIN_HCP = 'Sin tee no hay HCP para su match. Elige otro tee en vez de quitarlo.'

export interface TorneoDelTee {
  status: string | null
  course_id: string | null
  tees: string | null
  modo_juego: string | null
  hcp_calc_mode: string | null
}

/**
 * Con el torneo ya empezado, quitarle el tee a un jugador no puede dejarlo sin ninguno que sirva para su HCP
 * (`faltaElTeeDelHcp`): el inicio ya no lo vuelve a revisar. Antes de iniciar lo frena el gate (`motivoSinTee`), y en
 * gross o con HCP crudo el tee no cambia el resultado. Un error de lectura LANZA.
 */
export async function quitarElTeeLoDejaSinHcp(
  svc: Pick<SupabaseClient, 'from'>,
  torneo: TorneoDelTee,
  inscrito: InscritoConTee,
): Promise<boolean> {
  if (torneoSinEmpezar(torneo.status) || !elTeeDecideElHcp(torneo.hcp_calc_mode, torneo.modo_juego)) return false
  const { courseTees } = await contextoTeesDelTorneo(svc, canchaDeLosTeesDelTorneo(torneo), torneo.tees)
  return faltaElTeeDelHcp({ ...inscrito, tee_id: null }, courseTees, torneo.tees)
}
