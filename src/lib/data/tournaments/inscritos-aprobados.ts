// src/lib/data/tournaments/inscritos-aprobados.ts
//
// FUENTE ÚNICA de la consulta «cuántos inscritos aprobados tiene el torneo» (`INSCRITO_APROBADO_STATUS`): la usan el
// cupo al inscribir (`enrollPlayer`) y la hoja de cambios de «Editar torneo» (`leerTorneoParaEditar`). Devuelve el
// resultado crudo: cada uno decide qué hacer con un error (el cupo lo lanza; la hoja se abre igual, con null).

import type { SupabaseClient } from '@supabase/supabase-js'
import { INSCRITO_APROBADO_STATUS } from '@/golf/tournament-status'

export async function consultarInscritosAprobados(
  supabase: Pick<SupabaseClient, 'from'>,
  torneoId: string,
): Promise<{ count: number | null; error: unknown }> {
  const { count, error } = await supabase
    .from('players')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', torneoId)
    .eq('status', INSCRITO_APROBADO_STATUS)
  return { count, error }
}
