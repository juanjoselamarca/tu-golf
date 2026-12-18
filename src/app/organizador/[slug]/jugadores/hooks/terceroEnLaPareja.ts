import type { SupabaseClient } from '@supabase/supabase-js'
import { assignPlayerToGroup, limpiarHandicapDelComite } from '@/lib/data/tournaments/groups'
import { captureError } from '@/lib/error-tracking'
import { leerHandicapDeEquipo } from '@/lib/draft/team-config-legacy'
import { trioConHandicap } from '@/golf/torneo/trio-de-parejas'

/** ¿El trío de este torneo juega con la asignación de 3 (30/20/10) sin HCP a mano? No con un personalizado de parejas. */
export function trioConAsignacionOficial(teamConfig: unknown): boolean {
  return trioConHandicap(leerHandicapDeEquipo(teamConfig), null)
}

/** Los avisos del panel (`useToast`) que usa `sumarTerceroAPareja`. */
export interface AvisosDelTercero {
  showWarning: (titulo: string, detalle: string) => void
  showError: (titulo: string, detalle: string) => void
}

/** El aviso del HCP de un equipo que pasó a ser de 3, o null si no hay nada que decir. */
export function avisoDelHcpDelTrio(
  nombre: string,
  conOficial: boolean,
  teniaHcpDelComite: boolean,
): { titulo: string; detalle: string } | null {
  if (!conOficial) {
    return { titulo: 'Falta el HCP del equipo', detalle: `${nombre} ahora es de 3: fija su HCP a mano; sin él no se puede iniciar.` }
  }
  if (teniaHcpDelComite) {
    return { titulo: 'Revisa el HCP del equipo', detalle: `${nombre} ahora es de 3: juega con 30 %, 20 % y 10 %; fija de nuevo su HCP si quieres otro.` }
  }
  return null
}

/**
 * Suma un tercer jugador a una pareja de un scramble de parejas (el trío, trio-de-parejas.ts). Una sola función para
 * los dos caminos: «Sumarlo a un equipo de 3» (`sumarAlTrio`) y el selector de grupo (`handleAssignPlayer`).
 *   1. Mueve al jugador al grupo (`assignPlayerToGroup`: si estaba en otro, sale de ahí).
 *   2. Si la pareja tenía HCP fijado a mano, lo borra: era de los dos de antes (igual que `cambiar`).
 *   3. Avisa del HCP: con un personalizado de parejas falta fijarlo a mano (sin él no se inicia); con el oficial, solo
 *      si se borró uno.
 * Si el paso 1 falla, lanza (el llamador avisa a su modo). Lo del HCP lo avisa acá y nunca lanza.
 */
export async function sumarTerceroAPareja(args: {
  supabase: SupabaseClient
  playerId: string
  grupo: { id: string; name: string; handicap_comite?: number | null }
  conOficial: boolean
  avisos: AvisosDelTercero
  tournamentId: string
  onHandicapBorrado?: () => void
}): Promise<void> {
  const { supabase, playerId, grupo, conOficial, avisos, tournamentId, onHandicapBorrado } = args
  await assignPlayerToGroup(supabase, playerId, grupo.id)
  const teniaHcp = grupo.handicap_comite != null
  if (teniaHcp) {
    try {
      await limpiarHandicapDelComite(supabase, [grupo.id])
    } catch (e) {
      void captureError(e, { context: 'organizador.jugadores.tercero-en-la-pareja', meta: { tournamentId, grupoId: grupo.id, etapa: 'hcp' } })
      avisos.showError('Falta borrar el HCP del equipo', `Quedó de 3, pero no se borró el HCP que tenía ${grupo.name}. Corrígelo en su campo "HCP".`)
      onHandicapBorrado?.()
      return
    }
    onHandicapBorrado?.()
  }
  const aviso = avisoDelHcpDelTrio(grupo.name, conOficial, teniaHcp)
  if (aviso) avisos.showWarning(aviso.titulo, aviso.detalle)
}
