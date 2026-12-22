// src/lib/data/tournaments/remapear-tees-por-cancha.ts
//
// Al cambiar la cancha de un torneo, el tee elegido de cada inscrito pasa al tee equivalente de la cancha nueva
// (`remapearTeesDeInscritos`, mismo nombre y género). Sin esto, el `tee_id` seguía apuntando a la cancha anterior y el
// jugador quedaba en silencio sin tee (sin rating ni slope). Lo que no tiene equivalente queda en null y se cuenta:
// la pantalla avisa cuántos hay que volver a elegir en Inscritos.

import type { SupabaseClient } from '@supabase/supabase-js'
import { remapearTeesDeInscritos, type TeeParaRemapear } from '@/golf/courses/tee-equivalente'
import { contextoTeesDelTorneo } from './tabla-si-del-match'

type Cliente = Pick<SupabaseClient, 'from'>

/** Cuántos inscritos quedaron sin tee. LANZA si no pudo leer o escribir: el caller lo registra y avisa. */
export async function remapearTeesPorCambioDeCancha(supabase: Cliente, torneoId: string, canchaNueva: string): Promise<number> {
  const { data: inscritos, error: eIns } = await supabase
    .from('players')
    .select('id, tee_id')
    .eq('tournament_id', torneoId)
    .not('tee_id', 'is', null)
  if (eIns) throw new Error(`inscritos con tee: ${eIns.message}`)
  const conTee = (inscritos ?? []) as Array<{ id: string; tee_id: string | null }>
  if (conTee.length === 0) return 0

  // La cancha nueva con su carta hermana de género (rojo · Damas es un tee válido del torneo).
  const { courseTees } = await contextoTeesDelTorneo(supabase, canchaNueva, null)
  const idsViejos = [...new Set(conTee.map((p) => p.tee_id!))]
  const { data: viejos, error: eViejos } = await supabase.from('course_tees').select('id, nombre, genero').in('id', idsViejos)
  if (eViejos) throw new Error(`tees anteriores: ${eViejos.message}`)
  const teesViejos = new Map(((viejos ?? []) as TeeParaRemapear[]).map((t) => [t.id, t]))

  const { cambios, sinEquivalente } = remapearTeesDeInscritos(conTee, teesViejos, courseTees)
  for (const c of cambios) {
    const { error } = await supabase.from('players').update({ tee_id: c.teeId }).eq('id', c.playerId).eq('tournament_id', torneoId)
    if (error) throw new Error(`tee del inscrito ${c.playerId}: ${error.message}`)
  }
  return sinEquivalente
}
