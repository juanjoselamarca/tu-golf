// src/lib/data/tournaments/integrantes-de-los-grupos.ts
//
// Módulo hoja (sin imports de runtime): quién está en los grupos de salida. Lo usan «Revisar e iniciar»
// (`motivo-para-no-iniciar`), el panel del evento y la copa por iniciar (`copa.ts`) sin el ciclo copa ↔ motivo.
import { JUGADORES_POR_MATCH } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'

interface GrupoConIntegrantes {
  players: ReadonlyArray<{ player_id: string }>
}

/** Los aprobados que no están en ningún grupo de salida: sin grupo no reciben tarjeta y el torneo no inicia. */
export function jugadoresSinGrupo<J extends { id: string }>(approvedPlayers: J[], groups: readonly GrupoConIntegrantes[]): J[] {
  const agrupados = new Set<string>()
  for (const g of groups) for (const gp of g.players) agrupados.add(gp.player_id)
  return approvedPlayers.filter((p) => !agrupados.has(p.id))
}

/**
 * Un match listo para jugarse: exactamente `JUGADORES_POR_MATCH` integrantes (aprobados: pasar antes por
 * `soloAprobados`). Fuente única de «match completo»: la usan la hoja «Revisar e iniciar» (`motivoGruposDeMatchPlay`),
 * el panel del evento (`contarPreparacion`) y la copa por iniciar (un grupo de 3 o 4 no es un match).
 */
export function matchCompleto(g: GrupoConIntegrantes): boolean {
  return g.players.length === JUGADORES_POR_MATCH
}
