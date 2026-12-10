// src/lib/data/tournaments/integrantes-de-los-grupos.ts
//
// Módulo hoja (sin imports de src/lib/data): quién está en los grupos de salida. Lo usan «Revisar e iniciar»
// (`motivo-para-no-iniciar`), el panel del evento y la copa por iniciar (`copa.ts`) sin el ciclo copa ↔ motivo.
import { JUGADORES_POR_MATCH } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'

interface GrupoConIntegrantes {
  players: ReadonlyArray<{ player_id: string }>
}

/**
 * Los grupos con solo sus integrantes aprobados. Un inscrito pendiente o retirado
 * que quedó en un grupo no juega: no recibe tarjeta, no cuenta para el tamaño del
 * equipo y no deja una tarjeta "incompleta" por no estar en ella. Fuente única: la usan
 * «Iniciar torneo», la hoja «Revisar e iniciar», el panel y la copa (por iniciar y en juego).
 */
export function soloAprobados<G extends GrupoConIntegrantes>(
  groups: readonly G[],
  approvedPlayers: ReadonlyArray<{ id: string }>,
): G[] {
  const aprobados = new Set(approvedPlayers.map((p) => p.id))
  return groups.map((g) => ({ ...g, players: g.players.filter((gp) => aprobados.has(gp.player_id)) }))
}

/**
 * Los grupos con alguien adentro (pasar antes por `soloAprobados`: un grupo con solo pendientes cuenta como vacío).
 * Un grupo vacío no recibe tarjeta al iniciar ni cuenta como match: lo ignoran igual la hoja «Revisar e iniciar», el
 * panel del evento, la copa por iniciar y la copa en juego (no es un «match sin tarjeta» que deje la copa sin marcador).
 */
export function conJugadores<G extends GrupoConIntegrantes>(groups: readonly G[]): G[] {
  return groups.filter((g) => g.players.length > 0)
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
