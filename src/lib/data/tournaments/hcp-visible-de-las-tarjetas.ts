/**
 * src/lib/data/tournaments/hcp-visible-de-las-tarjetas.ts
 *
 * En qué escala se MUESTRA el HCP individual de cada tarjeta (`rondas_libres`): 18 (la regla general) o los 9 hoyos
 * que se juegan, en una tarjeta de una copa de 9 hoyos (`hcpVisibleEnLosHoyosQueSeJuegan`, Juanjo 8-dic). FUENTE ÚNICA
 * de las tres cargas que arman el HCP visible de una tarjeta: el scorer (`resolverHandicapsDelScorer`), la vista en
 * vivo de la ronda (`cargarRondaLibreEnVivo`) y el board del torneo (`fetchRondaLibreJugadoresConCourseHcp`). Las tres
 * pasan lo que devuelve a `resolverHandicapDisplayDeRonda`.
 *
 * Una tarjeta es de torneo si un grupo la apunta (`tournament_groups.ronda_libre_id`); la escala la decide el torneo,
 * nunca la tarjeta (una ronda libre de 9 hoyos sigue a 18). Solo se consulta por las tarjetas de 9 hoyos: fuera de
 * ellas el predicado da 18 sin leer nada.
 *
 * Si la lectura falla, o el torneo no se puede leer (RLS: solo los torneos publicados), la tarjeta queda en 18 y se
 * reporta: es un número a mostrar, y una lectura de más nunca puede dejar sin scorer ni sin vista en vivo a nadie. Lo
 * que puntúa no pasa por acá.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { escalaDelHcpVisible, type TorneoParaEscalaDelHcp } from '@/golf/torneo/hcp-visible-del-torneo'

/** Hoyos de la escala del HCP visible (`EscalaDelHcpVisible['hoyos']`). */
export type HoyosDelHcpVisible = 9 | 18

/** Columnas del torneo que pide el predicado (`TorneoParaEscalaDelHcp`). */
const COLUMNAS_DEL_TORNEO = 'hole_count, formato_juego, format, hoyo_inicio'

type FilaDelGrupo = { ronda_libre_id: string | null; tournaments: TorneoParaEscalaDelHcp | TorneoParaEscalaDelHcp[] | null }

/**
 * Escala del HCP visible de cada tarjeta, por id de ronda. Las que no están en el mapa (o no son de 9 hoyos) van a 18:
 * leer con `hoyosDelHcpVisibleDe`.
 */
export async function fetchHoyosDelHcpVisiblePorTarjeta(
  supabase: SupabaseClient,
  rondas: ReadonlyArray<{ id: string; holes: number | null }>,
): Promise<ReadonlyMap<string, HoyosDelHcpVisible>> {
  const deNueve = rondas.filter(r => r.holes === 9).map(r => r.id)
  const out = new Map<string, HoyosDelHcpVisible>()
  if (deNueve.length === 0) return out
  try {
    const { data, error } = await supabase
      .from('tournament_groups')
      .select(`ronda_libre_id, tournaments(${COLUMNAS_DEL_TORNEO})`)
      .in('ronda_libre_id', deNueve)
    if (error) throw error
    for (const g of (data ?? []) as unknown as FilaDelGrupo[]) {
      if (!g.ronda_libre_id) continue
      const torneo = Array.isArray(g.tournaments) ? g.tournaments[0] : g.tournaments
      if (!torneo) {
        void captureError(new Error('tarjeta de grupo sin torneo legible'), {
          context: 'data.hcpVisibleDeLasTarjetas', level: 'warning', meta: { rondaId: g.ronda_libre_id },
        })
        continue
      }
      out.set(g.ronda_libre_id, escalaDelHcpVisible(torneo).hoyos)
    }
  } catch (e) {
    void captureError(e, { context: 'data.hcpVisibleDeLasTarjetas', level: 'warning', meta: { rondas: deNueve.length } })
  }
  return out
}

/** La escala de una tarjeta en el mapa de `fetchHoyosDelHcpVisiblePorTarjeta`: 18 si no está. */
export function hoyosDelHcpVisibleDe(mapa: ReadonlyMap<string, HoyosDelHcpVisible>, rondaId: string): HoyosDelHcpVisible {
  return mapa.get(rondaId) ?? 18
}
