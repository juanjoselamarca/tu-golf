/**
 * src/lib/data/tournaments/cruce-de-la-tarjeta.ts
 *
 * ¿Esta tarjeta de grupo es la de un cruce de una llave de match play? FUENTE ÚNICA del predicado
 * (`esGrupoDeCruceDeLlave`) y de cómo se lee: un grupo es de un cruce si tiene fila en `tournament_bracket_matches`
 * (por `group_id`) y su torneo se juega con llave (`juegaConLlave`).
 *
 * Lo usan:
 * - el scorer (`tarjetaEsCruceDeLlave`, vía `fetchTorneoDeLaTarjeta`): un cruce sin terminar no se rellena con par al
 *   cerrar (`hoyosQueNoSeRellenan`), queda sin terminar y lo decide el comité;
 * - el cierre forzado del admin (`rondasDeCrucesDeLlave`): no cierra tarjetas de cruces;
 * - el avance tras cerrar tarjetas (`avanzarLlaveTrasCerrarTarjetas`), con el mismo predicado.
 *
 * Una base sin la llave (migración sin aplicar: `esBaseSinLlave`) no tiene cruces.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { esColumnaAusente, esTablaAusente, type ErrorPg } from '@/lib/data/pg-errors'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'

type Lector = Pick<SupabaseClient, 'from'>

const unaFila = <T>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null))

/** El predicado: el grupo tiene cruce y su torneo se juega con llave. */
export function esGrupoDeCruceDeLlave(bracketMode: string | null | undefined, cruce: unknown): boolean {
  return juegaConLlave(bracketMode) && unaFila(cruce as unknown[] | null) != null
}

/**
 * La base no tiene la llave (migración sin aplicar): la tabla, la columna `bracket_mode` o la relación embebida no
 * existen. Entonces no hay cruces. La relación ausente (PGRST200) se registra: en prod no debería pasar.
 */
export function esBaseSinLlave(error: ErrorPg, meta: Record<string, unknown>): boolean {
  if (esColumnaAusente(error, 'bracket_mode') || esTablaAusente(error)) return true
  if (error?.code !== 'PGRST200' || !(error.message ?? '').includes('tournament_bracket_matches')) return false
  void captureError(error, { context: 'llave.tras-cerrar-tarjeta.relacion-ausente', level: 'warning', meta })
  return true
}

/**
 * Scorer: ¿el grupo `grupoId` es un cruce de llave? Nunca lanza. Si la tabla no existe o la lectura falla, vale «no es
 * llave» (el scorer sigue como siempre); el fallo que no es «base sin llave» se registra con `captureError`.
 * `tournament_bracket_matches` la lee `authenticated` (el anotador tiene sesión).
 */
export async function tarjetaEsCruceDeLlave(supabase: Lector, grupoId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('tournament_bracket_matches')
      .select('id, tournaments(bracket_mode)').eq('group_id', grupoId).limit(1)
    if (error) {
      if (!esBaseSinLlave(error, { grupoId })) {
        void captureError(new Error(`cruce de la tarjeta: ${error.code ?? ''} ${error.message ?? ''}`.trim()), {
          context: 'scorer.cruce-de-llave', level: 'warning', meta: { grupoId },
        })
      }
      return false
    }
    const fila = unaFila(data as Array<{ id: string; tournaments: unknown }> | null)
    if (!fila) return false
    const torneo = unaFila(fila.tournaments as { bracket_mode?: string | null } | Array<{ bracket_mode?: string | null }> | null)
    return esGrupoDeCruceDeLlave(torneo?.bracket_mode, fila)
  } catch (err) {
    void captureError(err, { context: 'scorer.cruce-de-llave', level: 'warning', meta: { grupoId } })
    return false
  }
}

/** Tamaño de cada `.in()` de ids: la URL de PostgREST tiene un largo máximo. */
const LOTE = 100

/**
 * Servidor (cierre forzado): de `rondaIds`, las que son tarjetas de un cruce de llave. Una base sin la llave no tiene
 * ninguna. Cualquier otro error SE LANZA: «no pude leer» no es «no hay cruces», y quien cierra no debe cerrar a ciegas.
 */
export async function rondasDeCrucesDeLlave(svc: Lector, rondaIds: readonly string[]): Promise<Set<string>> {
  const cruces = new Set<string>()
  for (let i = 0; i < rondaIds.length; i += LOTE) {
    const { data, error } = await svc.from('tournament_groups')
      .select('ronda_libre_id, tournaments(bracket_mode), tournament_bracket_matches(id)')
      .in('ronda_libre_id', rondaIds.slice(i, i + LOTE))
    if (error) {
      if (esBaseSinLlave(error, { rondas: rondaIds.length })) return new Set()
      throw new Error(error.message)
    }
    for (const g of (data ?? []) as Array<{ ronda_libre_id: string | null; tournaments: unknown; tournament_bracket_matches: unknown }>) {
      const torneo = unaFila(g.tournaments as { bracket_mode?: string | null } | Array<{ bracket_mode?: string | null }> | null)
      if (g.ronda_libre_id && esGrupoDeCruceDeLlave(torneo?.bracket_mode, g.tournament_bracket_matches)) cruces.add(g.ronda_libre_id)
    }
  }
  return cruces
}
