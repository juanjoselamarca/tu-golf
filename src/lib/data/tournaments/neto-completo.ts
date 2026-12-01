// src/lib/data/tournaments/neto-completo.ts
//
// Lectura de `torneoPublicaNetoCompleto` (vista-publica.ts, LB-5) para un torneo que juega con
// tarjetas de grupo. FUENTE ÚNICA para /torneo/[slug] y el en vivo (página y rutas): las dos
// pantallas tienen que decidir igual qué ve el espectador sin sesión.

import type { SupabaseClient } from '@supabase/supabase-js'
import { isMatchPlayFormat, isTeamFormat } from '@/golf/formats'
import { torneoPublicaNetoCompleto } from './vista-publica'
import { captureError } from '@/lib/error-tracking'

/**
 * Match play: sí, sin leer nada. Equipos: lee `ronda_equipos.handicap_origen` de las tarjetas.
 * Si la lectura falla, se reporta y la respuesta es NO (la vista del anónimo queda en bruto, como
 * antes de D1): nunca se publica un neto sin saber que corresponde, y la tabla de equipos degrada
 * por su cuenta (`equiposNoDisponibles`) en vez de tumbar la respuesta entera.
 */
export async function leerTorneoPublicaNetoCompleto(
  supabase: Pick<SupabaseClient, 'from'>,
  formatoJuego: string | null | undefined,
  rondaIds: readonly string[],
): Promise<boolean> {
  if (isMatchPlayFormat(formatoJuego)) return true
  if (!isTeamFormat(formatoJuego) || rondaIds.length === 0) return false
  const { data, error } = await supabase.from('ronda_equipos').select('handicap_origen').in('ronda_id', [...rondaIds])
  if (error) {
    void captureError(error, { context: 'torneo.neto-completo.origenes', level: 'warning' })
    return false
  }
  return torneoPublicaNetoCompleto({
    formatoJuego,
    origenesDeEquipos: ((data ?? []) as Array<{ handicap_origen: string | null }>).map((e) => e.handicap_origen),
  })
}
