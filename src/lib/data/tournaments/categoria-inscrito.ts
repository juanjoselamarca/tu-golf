// src/lib/data/tournaments/categoria-inscrito.ts
//
// El organizador cambia la categoría de un inscrito desde el panel. En una copa (LB Open: Junior vs Senior) la
// categoría ES el lado del jugador (`copa.ts` arma los lados con `players.category_id`): quien se inscribió por link
// llega sin categoría y, sin esto, la copa no tiene marcador. Escribe con service role (la ruta ya validó que es el
// organizador). La categoría tiene que ser del mismo torneo; null la quita.

import { canchaDeLosTeesDelTorneo } from '@/golf/tournament-rounds'
import type { SupabaseClient } from '@supabase/supabase-js'
import { teeAFijarAlCambiarDeCategoria, teePropioVuelveASugerido, type InscritoParaTee } from '@/golf/courses/tee-sugerido'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { captureError } from '@/lib/error-tracking'
import { contextoTeesDelTorneo } from './contexto-tees-del-torneo'

/**
 * `ok_tee_sugerido`: se guardó y su tee confirmado volvió a «sugerido» (`players.tee_id` quedó en null).
 * `{ teeFijado }`: en juego, con la categoría nueva no le calzaba ningún tee; se le fijó el que venía jugando
 * (`teeAFijarAlCambiarDeCategoria`) y el panel lo refleja.
 */
export type ResultadoCategoriaInscrito =
  | 'ok' | 'ok_tee_sugerido' | { teeFijado: string } | 'categoria_ajena' | 'no_inscrito' | 'error'

type CategoriaDelTee = { default_tee_color: string | null; gender: string | null }
type InscritoLeido = Omit<InscritoParaTee, 'id'>

export async function asignarCategoriaInscrito(
  svc: SupabaseClient,
  torneoId: string,
  playerId: string,
  categoryId: string | null,
): Promise<ResultadoCategoriaInscrito> {
  let nueva: CategoriaDelTee | null = null
  if (categoryId !== null) {
    const { data: cat, error } = await svc
      .from('categories').select('id, default_tee_color, gender').eq('id', categoryId).eq('tournament_id', torneoId).maybeSingle()
    if (error) { void captureError(error, { context: 'torneo.categoria-inscrito.leer', meta: { torneoId, categoryId } }); return 'error' }
    if (!cat) return 'categoria_ajena'
    nueva = cat as CategoriaDelTee
  }
  const { data: leido, error: eP } = await svc
    .from('players').select('tee_id, genero, status, categories(default_tee_color, gender)')
    .eq('id', playerId).eq('tournament_id', torneoId).maybeSingle()
  if (eP) { void captureError(eP, { context: 'torneo.categoria-inscrito.leer-inscrito', meta: { torneoId, playerId } }); return 'error' }
  if (!leido) return 'no_inscrito'
  const antes: InscritoParaTee = { id: playerId, ...(leido as InscritoLeido) }
  const decision = await queHacerConElTee(svc, torneoId, antes, nueva)
  if (decision === 'error') return 'error'
  if (decision.fijar) {
    // Solo si sigue sin tee propio: si otro organizador le eligió uno entre medio, el suyo manda y se guarda el equipo.
    const { data, error } = await svc
      .from('players').update({ category_id: categoryId, tee_id: decision.fijar })
      .eq('id', playerId).eq('tournament_id', torneoId).is('tee_id', null)
      .select('id')
    if (error) { void captureError(error, { context: 'torneo.categoria-inscrito.escribir', meta: { torneoId, playerId } }); return 'error' }
    if ((data ?? []).length > 0) return { teeFijado: decision.fijar }
  }
  if (decision.soltar) {
    // Solo si el tee sigue siendo el que se leyó: si otro organizador se lo cambió entre medio, el suyo se respeta y
    // se guarda solo el equipo.
    const { data, error } = await svc
      .from('players').update({ category_id: categoryId, tee_id: null })
      .eq('id', playerId).eq('tournament_id', torneoId).eq('tee_id', antes.tee_id)
      .select('id')
    if (error) { void captureError(error, { context: 'torneo.categoria-inscrito.escribir', meta: { torneoId, playerId } }); return 'error' }
    if ((data ?? []).length > 0) return 'ok_tee_sugerido'
  }
  const { data, error } = await svc
    .from('players').update({ category_id: categoryId })
    .eq('id', playerId).eq('tournament_id', torneoId)
    .select('id, tee_id')
  if (error) { void captureError(error, { context: 'torneo.categoria-inscrito.escribir', meta: { torneoId, playerId } }); return 'error' }
  const fila = (data ?? [])[0] as { id: string; tee_id: string | null } | undefined
  if (!fila) return 'no_inscrito'
  // Tenía tee y ya no (otro organizador se lo quitó entre medio): el panel tiene que enterarse de que quedó sin él.
  return antes.tee_id && fila.tee_id === null ? 'ok_tee_sugerido' : 'ok'
}

/**
 * La categoría es un eslabón de la sugerencia de tee (`default_tee_color`, `gender`):
 * - Si el inscrito confirmó tal cual el tee que le sugería su equipo anterior, al cambiarlo se suelta
 *   (`teePropioVuelveASugerido`, que según el estado del torneo decide qué pasa si no queda sugerencia); uno elegido a
 *   mano se respeta.
 * - En juego y sin tee propio, si el equipo nuevo lo dejaría sin ningún tee válido, se le fija el que venía jugando
 *   (`teeAFijarAlCambiarDeCategoria`). Antes de iniciar no: la lista pide «Elegir tee» y el gate de inicio lo frena.
 * Si no se pueden leer los tees no se sabe qué hacer: 'error' y no se escribe nada (el panel revierte y avisa).
 */
async function queHacerConElTee(
  svc: SupabaseClient, torneoId: string, antes: InscritoParaTee, nueva: CategoriaDelTee | null,
): Promise<{ soltar: boolean; fijar: string | null } | 'error'> {
  try {
    const { data: t, error } = await svc.from('tournaments').select('course_id, tees, status').eq('id', torneoId).maybeSingle()
    if (error || !t) throw error ?? new Error('torneo no encontrado')
    const torneo = t as { course_id: string | null; tees: string | null; status: string | null }
    const antesDeIniciar = torneoSinEmpezar(torneo.status)
    if (!antes.tee_id && antesDeIniciar) return { soltar: false, fijar: null }
    const ctx = await contextoTeesDelTorneo(svc, canchaDeLosTeesDelTorneo(torneo), torneo.tees)
    const despues = { ...antes, categories: nueva }
    const teeT = { tournamentTeesGlobal: torneo.tees, courseTees: ctx.courseTees }
    if (antes.tee_id) return { soltar: teePropioVuelveASugerido(antes, despues, teeT, antesDeIniciar), fijar: null }
    return { soltar: false, fijar: teeAFijarAlCambiarDeCategoria(antes, despues, teeT) }
  } catch (err) {
    void captureError(err, { context: 'torneo.categoria-inscrito.tee-sugerido', meta: { torneoId, playerId: antes.id } })
    return 'error'
  }
}
