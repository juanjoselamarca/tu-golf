import type { SupabaseClient } from '@supabase/supabase-js'
import { assignPlayerToGroup, limpiarHandicapDelComite } from '@/lib/data/tournaments/groups'
import { captureError } from '@/lib/error-tracking'
import { leerHandicapDeEquipo } from '@/lib/draft/team-config-legacy'
import { trioConHandicap } from '@/golf/torneo/trio-de-parejas'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'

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

/** Un grupo tal como lo leyó el panel: lo que hace falta para saber si tenía HCP del comité y si quedó vacío. */
export interface GrupoConHcp {
  id: string
  name: string
  handicap_comite?: number | null
  players?: readonly { player_id: string }[]
}

/**
 * «Cambió quién integra el equipo»: la regla única para todo movimiento de jugadores antes del inicio (selector de
 * grupo, «Sin grupo», sumar al trío, intercambiar, desinscribir). El HCP que fijó el comité
 * (`tournament_groups.handicap_comite`, solo lo tienen los formatos de bola compartida) era de los que integraban el
 * equipo: si el equipo cambia, origen o destino, ese número ya no vale (p. ej. el que fijó para un trío no sirve para la
 * pareja que queda). Se borra y se avisa. Una falla del borrado se avisa acá y nunca lanza (el movimiento ya quedó).
 *   `grupos`: lo leído de la base (no la memoria de la pantalla). `tocados`: ids de origen y destino (null = ninguno).
 *   `movido`: el jugador que se movió y adónde, si `grupos` se leyó ANTES del movimiento; con eso se sabe qué grupo
 *   quedó vacío. Un grupo vacío se limpia igual pero no se avisa: no hay equipo que revisar.
 *   `excepto`: se borra igual, pero su aviso lo da el llamador (el trío tiene uno propio).
 * Devuelve `intentados` (los que tenían HCP y se intentó borrar) además de `borrados`: con una falla, el llamador sabe
 * si el HCP viejo que quedó es el de SU grupo (`fallaEnElGrupo`).
 *
 * Ventana conocida: mover y borrar el HCP son dos escrituras (tablas distintas, sin RPC). Entre una y otra (unos
 * milisegundos) otra pantalla puede leer el equipo nuevo con el HCP viejo. No llega a jugarse: el inicio relee la base
 * y, si el borrado falló, el aviso de error pide corregirlo a mano.
 */
export async function cambioQuienIntegraElEquipo(args: {
  supabase: SupabaseClient
  grupos: readonly GrupoConHcp[]
  tocados: readonly (string | null | undefined)[]
  avisos: AvisosDelTercero
  tournamentId: string
  onHandicapBorrado?: () => void
  excepto?: string
  movido?: { jugador: string; hacia: string | null }
}): Promise<{ borrados: string[]; intentados: string[]; fallo: boolean }> {
  const { supabase, grupos, tocados, avisos, tournamentId, onHandicapBorrado, excepto, movido } = args
  const ids = new Set(tocados.filter((t): t is string => !!t))
  const conHcp = grupos.filter((g) => ids.has(g.id) && g.handicap_comite != null)
  const intentados = conHcp.map((g) => g.id)
  if (conHcp.length === 0) return { borrados: [], intentados, fallo: false }
  try {
    await limpiarHandicapDelComite(supabase, conHcp.map((g) => g.id))
  } catch (e) {
    void captureError(e, { context: 'organizador.jugadores.cambio-del-equipo', meta: { tournamentId, grupos: conHcp.map((g) => g.id) } })
    avisos.showError('Falta borrar el HCP del equipo', `El cambio quedó, pero no se borró el HCP de ${unirNombres(conHcp.map((g) => g.name))}. Corrígelo en su campo "HCP".`)
    return { borrados: [], intentados, fallo: true }
  } finally {
    // Haya entrado o no, quien muestra el HCP relee lo que quedó en la base.
    onHandicapBorrado?.()
  }
  const quedoVacio = (g: GrupoConHcp) =>
    g.players != null && g.id !== movido?.hacia && g.players.filter((p) => p.player_id !== movido?.jugador).length === 0
  const avisar = conHcp.filter((g) => g.id !== excepto && !quedoVacio(g)).map((g) => g.name)
  if (avisar.length > 0) avisos.showWarning('Revisa el HCP del equipo', `Revisa el HCP de ${unirNombres(avisar)}: cambió quién lo integra.`)
  return { borrados: intentados, intentados, fallo: false }
}

/** ¿Quedó puesto el HCP viejo de este grupo porque su borrado falló? Ahí el error ya pidió corregirlo a mano. */
export function fallaEnElGrupo(r: { intentados: readonly string[]; fallo: boolean }, grupoId: string | null | undefined): boolean {
  return r.fallo && grupoId != null && r.intentados.includes(grupoId)
}

/**
 * Suma un tercer jugador a una pareja de un scramble de parejas (el trío, trio-de-parejas.ts). Una sola función para
 * los dos caminos: «Sumarlo a un equipo de 3» (`sumarAlTrio`) y el selector de grupo (`handleAssignPlayer`).
 *   1. Mueve al jugador al grupo (`assignPlayerToGroup`: si estaba en `origen`, sale de ahí).
 *   2. `cambioQuienIntegraElEquipo` con origen y destino: el HCP del comité de los dos se borra.
 *   3. Avisa del HCP del trío: con un personalizado de parejas falta fijarlo a mano (sin él no se inicia); con el
 *      oficial, solo si se borró uno.
 * Si el paso 1 falla, lanza (el llamador avisa a su modo). Lo del HCP lo avisa acá y nunca lanza; si el borrado falló en
 * el grupo del trío, no va el aviso del paso 3 (contradiría el error que pide corregirlo a mano).
 */
export async function sumarTerceroAPareja(args: {
  supabase: SupabaseClient
  playerId: string
  grupo: GrupoConHcp
  origen?: GrupoConHcp | null
  conOficial: boolean
  avisos: AvisosDelTercero
  tournamentId: string
  onHandicapBorrado?: () => void
}): Promise<void> {
  const { supabase, playerId, grupo, origen, conOficial, avisos, tournamentId, onHandicapBorrado } = args
  await assignPlayerToGroup(supabase, playerId, grupo.id)
  const r = await cambioQuienIntegraElEquipo({
    supabase, grupos: origen ? [origen, grupo] : [grupo], tocados: [origen?.id, grupo.id],
    avisos, tournamentId, onHandicapBorrado, excepto: grupo.id, movido: { jugador: playerId, hacia: grupo.id },
  })
  // Si quedó puesto el HCP viejo del trío, el error ya pidió corregirlo: su aviso lo contradiría. Si falló otro grupo
  // (el de origen), el trío igual necesita su aviso.
  if (fallaEnElGrupo(r, grupo.id)) return
  const aviso = avisoDelHcpDelTrio(grupo.name, conOficial, r.borrados.includes(grupo.id))
  if (aviso) avisos.showWarning(aviso.titulo, aviso.detalle)
}
