/**
 * src/lib/data/ronda-libre-cierre-forzado.ts
 *
 * Cierre forzado del admin (`/api/admin/actions/force-close`): finaliza las rondas en curso creadas antes de `corte`
 * (rondas abandonadas), SALVO las tarjetas de cruces de una llave (`rondasDeCrucesDeLlave`).
 *
 * Por qué se excluyen y no se cuenta el plazo desde el primer golpe: la tarjeta de un cruce nace cuando el cruce queda
 * listo (la ronda 1, al partir el torneo) y se juega cuando los dos jugadores se juntan, a veces días después. Su vida
 * la manejan la llave y el comité (plazo del cruce, walkover, «Decidir», cierre del torneo), no la regla de «ronda
 * abandonada». Cerrarla aquí la deja cerrada sin terminar y el cruce va al comité sin que nadie lo haya jugado; con el
 * plazo desde el primer golpe, un match que se juega en dos días (o que se retoma tras la lluvia) caería igual. Una
 * tarjeta de cruce abierta no estorba: la cierra el cierre del torneo.
 *
 * Si no se puede saber cuáles son de cruces (la lectura falla), no se cierra nada y se lanza: el cierre forzado no
 * cierra a ciegas. Una base sin la llave no tiene cruces.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { RONDA_EN_CURSO, RONDA_FINALIZADA } from '@/golf/ronda-libre/estado-ronda'
import { captureError } from '@/lib/error-tracking'
import { rondasDeCrucesDeLlave } from './tournaments/cruce-de-la-tarjeta'

/** Tamaño de cada `.in()` de ids: la URL de PostgREST tiene un largo máximo. */
const LOTE = 100

export interface RondaCerradaAlForzar {
  id: string
  codigo: string
  formato_juego: string | null
}

export async function cerrarRondasAbandonadas(
  svc: Pick<SupabaseClient, 'from'>,
  corte: string,
): Promise<{ cerradas: RondaCerradaAlForzar[]; crucesExcluidos: number }> {
  const { data: viejas, error } = await svc.from('rondas_libres').select('id')
    .eq('estado', RONDA_EN_CURSO).lt('created_at', corte)
  if (error) throw new Error(error.message)
  const ids = ((viejas ?? []) as Array<{ id: string }>).map((r) => r.id)
  if (ids.length === 0) return { cerradas: [], crucesExcluidos: 0 }

  const cruces = await rondasDeCrucesDeLlave(svc, ids)
  const aCerrar = ids.filter((id) => !cruces.has(id))
  const cerradas: RondaCerradaAlForzar[] = []
  for (let i = 0; i < aCerrar.length; i += LOTE) {
    // `estado = en_curso` otra vez: la que se cerró (o reabrió) entre la lectura y este UPDATE no se toca de más.
    const { data, error: uErr } = await svc.from('rondas_libres')
      .update({ estado: RONDA_FINALIZADA })
      .in('id', aCerrar.slice(i, i + LOTE))
      .eq('estado', RONDA_EN_CURSO)
      .select('id, codigo, formato_juego')
    if (uErr) {
      // Sin nada cerrado todavía: falla entera. Con lotes ya cerrados: se devuelven (su aviso y su llave siguen) y el
      // resto queda para la próxima vez; no se pierde en silencio.
      if (cerradas.length === 0) throw new Error(uErr.message)
      void captureError(new Error(uErr.message), { context: 'admin.force-close.lote', level: 'warning', meta: { cerradas: cerradas.length, pendientes: aCerrar.length - i } })
      break
    }
    cerradas.push(...((data ?? []) as RondaCerradaAlForzar[]))
  }
  return { cerradas, crucesExcluidos: cruces.size }
}
