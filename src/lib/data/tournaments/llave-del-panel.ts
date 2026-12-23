// src/lib/data/tournaments/llave-del-panel.ts
//
// Lo que lee la pestaña «Llave» del panel del organizador (PR 6 de las llaves, plan
// docs/superpowers/plans/2026-12-19-llaves-match-play.md §5, «Vistas: organizador»). La misma llave que ve el
// espectador (`armarLlaveEnVivo`, con el detalle del match: el organizador ve el neto) y, además, lo que necesitan
// sus acciones y que el en vivo no publica: el id de cada cruce (`decidir`) y el estado y el índice de cada inscrito
// (siembra antes de iniciar, D2/D3; reincorporar a un WD). Solo servidor (cliente de servicio: quien llama ya pasó
// el permiso del torneo).

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { indicesDePerfil } from '@/lib/data/indices-de-perfil'
import { nombresDePerfil } from '@/lib/data/nombres-de-perfil'
import { datoDeHandicapDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import { leerCrucesDeLaLlave, type CruceGuardado } from './llave'
import { armarLlaveEnVivo } from './llave-en-vivo-lectura'
import type { LlaveEnVivo } from './llave-en-vivo'
import type { GrupoConTarjeta } from './match-del-grupo'
import { nombreDelInscrito } from './motivo-para-no-iniciar'
import { START_PLAYER_SELECT, type StartPlayer } from './startTournament'

/** Un inscrito como lo usa la pestaña Llave. `indice`: el de su inscripción (D3, `datoDeHandicapDelInscrito`). */
export interface InscritoDeLaLlave {
  id: string
  nombre: string
  indice: number | null
  status: string | null
}

export interface LlaveDelPanel {
  /** La llave con el detalle del match; null = sin armar. */
  llave: LlaveEnVivo | null
  /**
   * Los cruces como están guardados (vacío = sin armar): el id de cada uno (lo pide `decidir`) y las filas que mira la lista de inicio (`motivoDeLaLlaveParaIniciar`).
   */
  filas: CruceGuardado[]
  /** Todos los inscritos (cualquier estado). */
  inscritos: InscritoDeLaLlave[]
}

/** Lo que ve el organizador si la llave no se pudo leer (la pestaña ofrece reintentar). */
export const MENSAJE_LLAVE_SIN_LEER = 'No se pudo leer la llave. Intenta de nuevo.'

/** La llave del panel. Lanza si una lectura falla o si la llave guardada está inconsistente (no se muestra rota). */
export async function leerLlaveDelPanel(
  svc: SupabaseClient,
  torneo: { id: string; hcp_calc_mode?: string | null },
): Promise<LlaveDelPanel> {
  const [cruces, jugadores] = await Promise.all([
    leerCrucesDeLaLlave(svc, torneo.id),
    svc.from('players').select(START_PLAYER_SELECT).eq('tournament_id', torneo.id),
  ])
  if (jugadores.error) throw new Error(jugadores.error.message)
  const inscritos = ((jugadores.data ?? []) as unknown as StartPlayer[]).map((p) => ({
    id: p.id,
    nombre: nombreDelInscrito(p),
    indice: datoDeHandicapDelInscrito(p, torneo.hcp_calc_mode),
    status: p.status ?? null,
  }))
  if (cruces.length === 0) return { llave: null, filas: [], inscritos }

  // Las tarjetas de los cruces por jugarse: los grupos del torneo con sus enlaces (como los trae la fila del en vivo).
  const { data: grupos, error } = await svc
    .from('tournament_groups')
    .select('id, ronda_libre_id, tournament_group_players(player_id, jugador_ronda_id)')
    .eq('tournament_id', torneo.id)
  if (error) throw new Error(error.message)
  const llave = await armarLlaveEnVivo(svc, { id: torneo.id, tournament_groups: (grupos ?? []) as unknown as GrupoConTarjeta[] }, {
    leerCruces: async () => cruces,
    leerNombres: nombresDePerfil,
    leerIndices: indicesDePerfil,
    conDetalle: true,
  })
  return { llave, filas: cruces, inscritos }
}
