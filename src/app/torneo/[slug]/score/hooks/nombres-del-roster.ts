// Nombre de cada inscrito en el selector «¿Quién eres?» del scorer del torneo. Extraído de page.tsx («el que toca, ordena»).

import type { ScoringPlayer as Player } from '@/lib/data/tournaments/scoring'

/** Nombre visible del jugador: registrado usa profiles.name, invitado usa player_name.
 *  `nombresServidor`: el relleno de `/api/torneos/[slug]/nombres` para el visor SIN
 *  sesión — la policy SELECT de `profiles` es `TO authenticated`, así que el embed
 *  llega null y el selector "¿Quién eres?" quedaba con N filas que decían "Jugador". */
export function playerDisplayName(p: Player, nombresServidor: Record<string, string> = {}): string {
  // El del servidor va ANTES de `player_name`: ya es el resultado de
  // `resolveLegacyPlayerName` (perfil → player_name → 'Jugador'), así que nunca
  // es peor. Al revés, un inscrito con cuenta Y `player_name` tipeado por el
  // organizador salía "juanito" acá y "Juan Pérez" en el board: dos etiquetas
  // para la misma tarjeta, justo la confusión que este arreglo vino a cerrar.
  // `||` y no `??`: un nombre en blanco no es un nombre.
  return p.profiles?.name?.trim() || nombresServidor[p.id]?.trim() || p.player_name?.trim() || 'Jugador'
}

/** ¿Falta el nombre de algún inscrito CON cuenta? (visor sin sesión). MISMO
 *  predicado que `nombresFaltantes` de la capa de datos: lo que decide es tener
 *  `user_id` sin nombre de perfil, no si además hay `player_name`. */
export function faltanNombres(roster: readonly Player[]): boolean {
  return roster.some((p) => !p.profiles?.name?.trim() && !!p.user_id)
}
