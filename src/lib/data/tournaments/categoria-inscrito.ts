// src/lib/data/tournaments/categoria-inscrito.ts
//
// El organizador cambia la categoría de un inscrito desde el panel. En una copa (LB Open: Junior vs Senior) la
// categoría ES el lado del jugador (`copa.ts` arma los lados con `players.category_id`): quien se inscribió por link
// llega sin categoría y, sin esto, la copa no tiene marcador. Escribe con service role (la ruta ya validó que es el
// organizador). La categoría tiene que ser del mismo torneo; null la quita.

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'

export type ResultadoCategoriaInscrito = 'ok' | 'categoria_ajena' | 'no_inscrito' | 'error'

export async function asignarCategoriaInscrito(
  svc: SupabaseClient,
  torneoId: string,
  playerId: string,
  categoryId: string | null,
): Promise<ResultadoCategoriaInscrito> {
  if (categoryId !== null) {
    const { data: cat, error } = await svc
      .from('categories').select('id').eq('id', categoryId).eq('tournament_id', torneoId).maybeSingle()
    if (error) { void captureError(error, { context: 'torneo.categoria-inscrito.leer', meta: { torneoId, categoryId } }); return 'error' }
    if (!cat) return 'categoria_ajena'
  }
  const { data, error } = await svc
    .from('players').update({ category_id: categoryId })
    .eq('id', playerId).eq('tournament_id', torneoId)
    .select('id')
  if (error) { void captureError(error, { context: 'torneo.categoria-inscrito.escribir', meta: { torneoId, playerId } }); return 'error' }
  return (data ?? []).length === 0 ? 'no_inscrito' : 'ok'
}
