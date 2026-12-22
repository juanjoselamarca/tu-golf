// src/lib/data/tournaments/leer-colocar.ts
//
// La lectura de `colocarInscrito` (agregar, mover o borrar a un inscrito con el torneo en juego, #814): el inscrito, su
// grupo de origen y el destino, cada uno con su tarjeta. Separada de colocarInscrito.ts para que ese archivo quede bajo
// las 600 líneas («el que toca, ordena»); el plan y la escritura siguen allá.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { ScoresDeTarjeta } from '@/golf/ronda-libre/tarjeta-historica'
import { handicapDeEquipoFijado, type HandicapOrigen } from '@/golf/ronda-libre/equipos-de-club'
import { START_PLAYER_SELECT, type StartPlayer } from './startTournament'

/** `players` con lo que entra a la huella de `p_esperado` (`category_id` no está en `START_PLAYER_SELECT`). */
export const INSCRITO_PARA_COLOCAR_SELECT = `${START_PLAYER_SELECT}, category_id`

export interface InscritoLeido extends StartPlayer {
  category_id: string | null
}

/** Un grupo del torneo con su tarjeta, tal como lo lee la gestión. */
export interface GrupoLeido {
  id: string
  ronda_libre_id: string | null
  /** Todos sus inscritos (`tournament_group_players`), también WD/DQ y sin aprobar. */
  jugadores: InscritoLeido[]
  /** Las filas de su tarjeta (`ronda_libre_jugadores`), también las de WD/DQ. */
  filas: Array<{ id: string; scores: ScoresDeTarjeta | null }>
  /** `ronda_equipos.scores` de su tarjeta (bola compartida), o null si no hay equipo. */
  equipoScores: ScoresDeTarjeta | null
  /** El hándicap guardado de su equipo (`ronda_equipos`), o null si no hay equipo. */
  equipoHandicap: { completo: number | null; juego: number | null } | null
  /** El hándicap de su equipo está fijado (`handicapDeEquipoFijado`: comité o club): mover inscritos no lo recalcula. */
  equipoHandicapFijado?: boolean
  /** `tournament_groups.handicap_comite` (LB Open): el número que fijó el comité, o null. */
  handicapComite?: number | null
  /** Su tarjeta (`rondas_libres`), o null si el grupo todavía no la tiene. */
  tarjeta: { estado: string | null; holes: number; hoyo_inicio: number | null } | null
}

export interface LecturaDeColocar {
  inscrito: InscritoLeido
  /** Su fila en la tarjeta de su grupo (`tournament_group_players.jugador_ronda_id`). */
  jugadorRondaId: string | null
  origen: GrupoLeido | null
  destino: GrupoLeido | null
  /** ¿Anotó en su tarjeta individual del torneo (`rounds` → `hole_scores`, #828)? */
  golpesEnTarjetaIndividual: boolean
}

export type LecturaFallida = 'no-existe' | 'grupo-no-existe' | 'inconsistente'

/** `numeric` llega como number; por si acaso, string → number. */
export function numeroONull(v: unknown): number | null {
  if (v == null) return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

function normalizar(p: InscritoLeido): InscritoLeido {
  return { ...p, handicap_at_registration: numeroONull(p.handicap_at_registration), category_id: p.category_id ?? null }
}

/**
 * Lee al inscrito, su grupo actual (origen) y el destino con sus tarjetas. `destinoId` null = borrar.
 * 'inconsistente' = el inscrito aparece en más de un grupo (la RPC también lo rechaza).
 */
export async function leerColocar(
  svc: SupabaseClient,
  torneoId: string,
  playerId: string,
  destinoId: string | null,
): Promise<LecturaDeColocar | LecturaFallida> {
  const { data: player, error: pErr } = await svc
    .from('players')
    .select(INSCRITO_PARA_COLOCAR_SELECT)
    .eq('id', playerId)
    .eq('tournament_id', torneoId)
    .maybeSingle()
  if (pErr) throw pErr
  if (!player) return 'no-existe'
  const inscrito = normalizar(player as unknown as InscritoLeido)

  const { data: grupos, error: gErr } = await svc
    .from('tournament_groups')
    .select('id, ronda_libre_id, handicap_comite')
    .eq('tournament_id', torneoId)
  if (gErr) throw gErr
  const delTorneo = new Map(((grupos ?? []) as Array<GrupoDelTorneo>).map((g) => [g.id, g]))
  if (destinoId && !delTorneo.has(destinoId)) return 'grupo-no-existe'

  const { data: enlaces, error: eErr } = await svc
    .from('tournament_group_players')
    .select('group_id, jugador_ronda_id')
    .eq('player_id', playerId)
  if (eErr) throw eErr
  const suyos = ((enlaces ?? []) as Array<{ group_id: string; jugador_ronda_id: string | null }>).filter((e) => delTorneo.has(e.group_id))
  if (suyos.length > 1) return 'inconsistente'
  const enlace = suyos[0] ?? null

  const ids = [...new Set([enlace?.group_id, destinoId].filter((x): x is string => !!x))]
  const leidos = new Map<string, GrupoLeido>()
  for (const id of ids) leidos.set(id, await leerGrupo(svc, delTorneo.get(id)!))

  // #828: un inscrito anota en su tarjeta individual del torneo. Cualquier hole_score cuenta (espejo de la RPC).
  const { data: rondas, error: rErr } = await svc
    .from('rounds')
    .select('id, hole_scores(id)')
    .eq('tournament_id', torneoId)
    .eq('player_id', playerId)
  if (rErr) throw rErr
  const golpesEnTarjetaIndividual = ((rondas ?? []) as Array<{ hole_scores: unknown[] | null }>).some((r) => (r.hole_scores?.length ?? 0) > 0)

  return {
    inscrito,
    jugadorRondaId: enlace?.jugador_ronda_id ?? null,
    origen: enlace ? leidos.get(enlace.group_id)! : null,
    destino: destinoId ? leidos.get(destinoId)! : null,
    golpesEnTarjetaIndividual,
  }
}

export type GrupoDelTorneo = { id: string; ronda_libre_id: string | null; handicap_comite?: unknown }

export async function leerGrupo(svc: SupabaseClient, g: GrupoDelTorneo): Promise<GrupoLeido> {
  const handicapComite = numeroONull(g.handicap_comite)
  const { data: tgps, error: tErr } = await svc.from('tournament_group_players').select('player_id').eq('group_id', g.id)
  if (tErr) throw tErr
  const playerIds = ((tgps ?? []) as Array<{ player_id: string }>).map((t) => t.player_id)
  let jugadores: InscritoLeido[] = []
  if (playerIds.length > 0) {
    const { data, error } = await svc.from('players').select(INSCRITO_PARA_COLOCAR_SELECT).in('id', playerIds)
    if (error) throw error
    jugadores = ((data ?? []) as unknown as InscritoLeido[]).map(normalizar)
  }
  if (!g.ronda_libre_id) return { id: g.id, ronda_libre_id: null, jugadores, filas: [], equipoScores: null, equipoHandicap: null, handicapComite, tarjeta: null }

  const { data: rl, error: rlErr } = await svc
    .from('rondas_libres')
    .select('estado, holes, hoyo_inicio, ronda_libre_jugadores(id, scores), ronda_equipos(scores, handicap_equipo, handicap_equipo_juego, handicap_origen)')
    .eq('id', g.ronda_libre_id)
    .maybeSingle()
  if (rlErr) throw rlErr
  const card = rl as {
    estado: string | null
    holes: number | null
    hoyo_inicio: number | null
    ronda_libre_jugadores: Array<{ id: string; scores: ScoresDeTarjeta | null }> | null
    ronda_equipos: Array<{
      scores: ScoresDeTarjeta | null
      handicap_equipo: unknown
      handicap_equipo_juego: unknown
      handicap_origen?: HandicapOrigen | null
    }> | null
  } | null
  const equipo = card?.ronda_equipos?.[0] ?? null
  return {
    id: g.id,
    ronda_libre_id: g.ronda_libre_id,
    jugadores,
    filas: card?.ronda_libre_jugadores ?? [],
    equipoScores: equipo?.scores ?? null,
    equipoHandicap: equipo ? { completo: numeroONull(equipo.handicap_equipo), juego: numeroONull(equipo.handicap_equipo_juego) } : null,
    equipoHandicapFijado: equipo ? handicapDeEquipoFijado(equipo) : false,
    handicapComite,
    tarjeta: card ? { estado: card.estado, holes: card.holes ?? 18, hoyo_inicio: card.hoyo_inicio } : null,
  }
}
