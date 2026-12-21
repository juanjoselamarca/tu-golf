/**
 * src/lib/data/tournaments/trio-en-juego.ts
 *
 * Con el torneo en juego, ¿el grupo destino de un scramble de parejas puede recibir al tercero? Lee lo que
 * `puedeRecibirAlTercero` (trio-de-parejas.ts) necesita: cuántos aprobados quedan DESPUÉS de colocar (el que llega sin
 * aprobar entra aprobado, D12; uno nuevo del alta también suma) y si OTRO grupo ya es de 3 (sin contar al que se mueve,
 * que deja su grupo). Lo usa `colocarInscrito` para exigir en juego el mismo tope que el panel (`maxJugadoresDelGrupo`).
 * Un error de lectura LANZA (el caller falla cerrado).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { inscritoAprobado } from '@/golf/tournament-status'
import { resolveFormatoJuego } from '@/golf/formats'
import { estadoDelInscrito, tamanoDeEquipoConfigurado, type TamanoDeEquipoEnJuego } from '@/golf/torneo/gestion-en-juego'
import { leerHandicapDeEquipo } from '@/lib/draft/team-config-legacy'
import { esScrambleDeParejas, type PosibleTrio } from '@/golf/torneo/trio-de-parejas'

export type ConteoDelTrio = Pick<PosibleTrio, 'aprobados' | 'hayOtroTrio'>

export async function leerTrioDelDestino(
  svc: Pick<SupabaseClient, 'from'>,
  torneoId: string,
  destinoId: string,
  /** El que se coloca ('' si todavía no existe: alta con grupo). */
  inscritoId: string,
  tamano: number,
): Promise<ConteoDelTrio> {
  const [{ data: players, error: pErr }, { data: grupos, error: gErr }] = await Promise.all([
    svc.from('players').select('id, status').eq('tournament_id', torneoId),
    svc.from('tournament_groups').select('id').eq('tournament_id', torneoId),
  ])
  if (pErr || gErr) throw pErr ?? gErr
  const lista = (players ?? []) as Array<{ id: string; status: string | null }>
  const ids = ((grupos ?? []) as Array<{ id: string }>).map((g) => g.id)
  const { data: enlaces, error: eErr } = ids.length > 0
    ? await svc.from('tournament_group_players').select('group_id, player_id').in('group_id', ids)
    : { data: [], error: null }
  if (eErr) throw eErr

  const yaCuenta = lista.some((p) => p.id === inscritoId && inscritoAprobado(p.status))
  const aprobados = lista.filter((p) => inscritoAprobado(p.status)).length + (yaCuenta ? 0 : 1)

  const estado = new Map(lista.map((p) => [p.id, p.status]))
  const compitenPorGrupo = new Map<string, number>()
  for (const e of (enlaces ?? []) as Array<{ group_id: string; player_id: string }>) {
    if (e.group_id === destinoId || e.player_id === inscritoId) continue
    if (estadoDelInscrito(estado.get(e.player_id) ?? null) !== 'compite') continue
    compitenPorGrupo.set(e.group_id, (compitenPorGrupo.get(e.group_id) ?? 0) + 1)
  }
  return { aprobados, hayOtroTrio: [...compitenPorGrupo.values()].some((n) => n > tamano) }
}

/** Solo en un scramble de parejas con destino se lee el conteo del trío; si no, null (el destino no puede ser el trío). */
export async function trioDelDestino(
  svc: Pick<SupabaseClient, 'from'>,
  torneo: { id: string; team_config?: unknown; format?: string | null; formato_juego?: string | null },
  destinoId: string | null,
  inscritoId: string,
): Promise<ConteoDelTrio | null> {
  const tamano = tamanoDeEquipoConfigurado(torneo.team_config)
  if (!destinoId || tamano == null || !esScrambleDeParejas(resolveFormatoJuego(torneo), tamano)) return null
  return leerTrioDelDestino(svc, torneo.id, destinoId, inscritoId, tamano)
}

/**
 * El tope del equipo del grupo destino con el torneo en juego (`politicaDeColocar`): el tamaño que fijó el organizador
 * y, si el destino puede ser el trío de un scramble de parejas, su conteo (`trioDelDestino`). Una sola fuente para
 * colocar y para deshacer el retiro (`leerTopeDelEquipoAlVolver`).
 */
export function tamanoDelEquipoEnJuego(
  teamConfig: unknown,
  destino: { handicapComite?: number | null } | null,
  trio: ConteoDelTrio | null,
): TamanoDeEquipoEnJuego {
  return {
    tamano: tamanoDeEquipoConfigurado(teamConfig),
    trio: trio && destino
      ? { handicap: leerHandicapDeEquipo(teamConfig), handicapComite: destino.handicapComite ?? null, ...trio }
      : null,
  }
}
