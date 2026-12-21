// src/lib/data/tournaments/materializar-grupo.ts
//
// Crear la tarjeta compartida de UN grupo de un torneo: la usa el inicio (todos los grupos de la ronda 1) y la llave
// de match play (el grupo de un cruce que se completa después del inicio, plan
// docs/superpowers/plans/2026-12-19-llaves-match-play.md §5). Una sola fuente: cancha, hoyos, % (`hcp_pct`), tee por
// jugador (LB-24) y el hándicap de la inscripción (D3) salen de lo mismo en los dos caminos.
//
//  - `leerContextoDeMaterializar`: lo que toda tarjeta del torneo comparte (ronda, hándicap de equipo, tees), leído
//    UNA vez por llamada.
//  - `materializarGrupoDelTorneo`: arma la tarjeta de un grupo con ese contexto (`materializeGroupScorecard`: todo o
//    nada, deshace lo propio si algo falla).

import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchRoundPlayConfig } from './rounds'
import { contextoTeesDelTorneo } from './tabla-si-del-match'
import {
  fetchContextoHcpDeEquipos,
  materializeGroupScorecard,
  type ContextoHcpDeEquipos,
  type GroupResult,
  type StartGroup,
  type StartPlayer,
  type StartRoundConfig,
  type StartTournamentInfo,
} from './startTournament'
import type { ContextoTeesDelTorneo } from '@/golf/ronda-libre/tee-de-la-tarjeta-de-torneo'
import type { TournamentForRounds } from './rounds'

/** El torneo como lo necesita una tarjeta de grupo (lo trae `leerParaIniciar` o `leerTorneoParaMaterializar`). */
export type TorneoParaMaterializar = StartTournamentInfo & TournamentForRounds & { organizer_id: string }

/** Lo que comparten todas las tarjetas del torneo en una llamada. */
export interface ContextoDeMaterializar {
  ronda1: StartRoundConfig
  /** Scramble/foursome: ratings, tees y par de la ronda; null en otros formatos. */
  hcpEquipos: ContextoHcpDeEquipos | null
  /** Tees de la cancha y de su variante de género: cada fila nace con el tee del inscrito (LB-24). */
  teesDelTorneo: ContextoTeesDelTorneo
}

/** No se pudieron leer los tees de la cancha: quien llama responde con su copy (el inicio, un 500 propio). */
export class ErrorTeesDelTorneo extends Error {
  constructor(readonly causa: unknown) {
    super('No se pudieron leer los tees de la cancha')
    this.name = 'ErrorTeesDelTorneo'
  }
}

/**
 * Lee el contexto de las tarjetas del torneo. `fecha`: la de la tarjeta (el inicio pasa la fecha corrida si el torneo
 * se inicia tarde; la llave, la del día). Lanza `ErrorTeesDelTorneo` si fallan los tees; cualquier otra lectura que
 * falle, lanza su error tal cual.
 */
export async function leerContextoDeMaterializar(
  svc: SupabaseClient,
  torneo: TorneoParaMaterializar,
  fecha: string | null,
): Promise<ContextoDeMaterializar> {
  const ronda1 = await fetchRoundPlayConfig(svc, { ...torneo, date_start: fecha }, 1)
  const hcpEquipos = await fetchContextoHcpDeEquipos(svc, torneo, ronda1)
  let teesDelTorneo: ContextoTeesDelTorneo
  try {
    teesDelTorneo = await contextoTeesDelTorneo(svc, ronda1.courseId, torneo.tees)
  } catch (err) {
    throw new ErrorTeesDelTorneo(err)
  }
  return { ronda1, hcpEquipos, teesDelTorneo }
}

/**
 * Arma la tarjeta compartida de un grupo del torneo (a nombre del organizador). `inscritos`: los aprobados del
 * torneo; cada integrante del grupo tiene que estar entre ellos.
 */
export function materializarGrupoDelTorneo(
  svc: SupabaseClient,
  args: { torneo: TorneoParaMaterializar; grupo: StartGroup; inscritos: StartPlayer[]; contexto: ContextoDeMaterializar },
): Promise<GroupResult> {
  const { torneo, grupo, inscritos, contexto } = args
  return materializeGroupScorecard(svc, {
    tournament: torneo,
    group: grupo,
    players: inscritos,
    ronda1: contexto.ronda1,
    creatorId: torneo.organizer_id,
    hcpEquipos: contexto.hcpEquipos,
    teesDelTorneo: contexto.teesDelTorneo,
  })
}
