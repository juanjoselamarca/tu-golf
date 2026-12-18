// src/lib/data/tournaments/categoria-inscrito.ts
//
// El organizador cambia la categoría de un inscrito desde el panel. En una copa (LB Open: Junior vs Senior) la
// categoría ES el lado del jugador (`copa.ts` arma los lados con `players.category_id`): quien se inscribió por link
// llega sin categoría y, sin esto, la copa no tiene marcador. Escribe con service role (la ruta ya validó que es el
// organizador). La categoría tiene que ser del mismo torneo; null la quita.

import type { SupabaseClient } from '@supabase/supabase-js'
import { teePropioVuelveASugerido, type InscritoParaTee } from '@/golf/courses/tee-sugerido'
import { captureError } from '@/lib/error-tracking'
import { contextoTeesDelTorneo } from './contexto-tees-del-torneo'

/** `ok_tee_sugerido`: se guardó y su tee confirmado volvió a «sugerido» (`players.tee_id` quedó en null). */
export type ResultadoCategoriaInscrito = 'ok' | 'ok_tee_sugerido' | 'categoria_ajena' | 'no_inscrito' | 'error'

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
  const limpiarTee = await teeVuelveASugerido(svc, torneoId, { id: playerId, ...(leido as InscritoLeido) }, nueva)
  const { data, error } = await svc
    .from('players').update({ category_id: categoryId, ...(limpiarTee ? { tee_id: null } : {}) })
    .eq('id', playerId).eq('tournament_id', torneoId)
    .select('id')
  if (error) { void captureError(error, { context: 'torneo.categoria-inscrito.escribir', meta: { torneoId, playerId } }); return 'error' }
  if ((data ?? []).length === 0) return 'no_inscrito'
  return limpiarTee ? 'ok_tee_sugerido' : 'ok'
}

/**
 * La categoría es un eslabón de la sugerencia de tee (`default_tee_color`, `gender`). Si el inscrito confirmó tal cual
 * el tee que le sugería su equipo anterior, al cambiarlo vuelve a «sugerido» con el del equipo nuevo
 * (`teePropioVuelveASugerido`); uno elegido a mano se respeta. Si no se pueden leer los tees, el cambio de equipo
 * igual se guarda (es lo que pidió el organizador) y el tee queda como estaba: se registra.
 */
async function teeVuelveASugerido(
  svc: SupabaseClient, torneoId: string, antes: InscritoParaTee, nueva: CategoriaDelTee | null,
): Promise<boolean> {
  if (!antes.tee_id) return false
  try {
    const { data: t, error } = await svc.from('tournaments').select('course_id, tees').eq('id', torneoId).maybeSingle()
    if (error || !t) throw error ?? new Error('torneo no encontrado')
    const torneo = t as { course_id: string | null; tees: string | null }
    const ctx = await contextoTeesDelTorneo(svc, torneo.course_id, torneo.tees)
    return teePropioVuelveASugerido(antes, { ...antes, categories: nueva }, { tournamentTeesGlobal: torneo.tees, courseTees: ctx.courseTees })
  } catch (err) {
    void captureError(err, { context: 'torneo.categoria-inscrito.tee-sugerido', meta: { torneoId, playerId: antes.id } })
    return false
  }
}
