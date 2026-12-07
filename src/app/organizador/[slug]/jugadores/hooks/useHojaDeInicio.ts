'use client'

import { useMemo, useState } from 'react'
import { resolveFormatoJuego } from '@/golf/formats'
import { inscritoAprobado } from '@/golf/tournament-status'
import { playerGenderOf, resolvePlayerTee, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { listaDeChequeoDeInicio, type ListaDeChequeoDeInicio } from '@/lib/data/tournaments/lista-de-chequeo-de-inicio'
import type { Player, Tournament, TournamentGroup } from '../types'

/**
 * Aprobados a los que ningún tee les calza (el mismo resolver que el motor y la sección de tees). Sin tees en la
 * cancha no hay nada que elegir: nadie falta.
 */
export function idsSinTee(
  inscritos: ReadonlyArray<Pick<Player, 'id' | 'status' | 'tee_id' | 'genero' | 'categories'>>,
  courseTees: CourseTeeRow[],
  tournamentTeesGlobal: string | null,
): string[] {
  if (courseTees.length === 0) return []
  return inscritos
    .filter((p) => inscritoAprobado(p.status))
    .filter((p) => resolvePlayerTee({
      playerTeeId: p.tee_id ?? null,
      categoryDefaultTeeColor: p.categories?.default_tee_color ?? null,
      tournamentTeesGlobal,
      courseTees,
      playerGender: playerGenderOf(p),
    }).tee == null)
    .map((p) => p.id)
}

interface Args {
  tournament: Tournament
  players: Player[]
  groups: TournamentGroup[]
  gruposCargados: boolean
  /** Los tees de la cancha; vacía si no tiene tees. */
  courseTees: CourseTeeRow[]
  /** Las categorías del torneo: en una copa, sus dos equipos. */
  categorias: ReadonlyArray<{ id: string; name: string }>
  /** Los tees ya se leyeron: antes, una lista vacía diría «Índice y tee de todos» en verde sin haberlos mirado. */
  teesCargados: boolean
}

/** La hoja «Iniciar torneo»: abierta o no, y su lista de chequeo (null hasta leer los grupos y los tees). */
export function useHojaDeInicio({ tournament, players, groups, gruposCargados, courseTees, teesCargados, categorias }: Args) {
  const [abierta, setAbierta] = useState(false)
  const lista = useMemo<ListaDeChequeoDeInicio | null>(() => {
    if (!gruposCargados || !teesCargados) return null
    return listaDeChequeoDeInicio({
      format: resolveFormatoJuego(tournament),
      players,
      groups,
      teamConfig: tournament.team_config,
      hcpCalcMode: tournament.hcp_calc_mode,
      // Lo mismo que el motivo del panel (`useTournamentLifecycle`): la hoja y el botón dicen lo mismo.
      torneo: {
        holeCount: tournament.hole_count,
        organizerId: tournament.organizer_id,
        hoyoInicio: tournament.hoyo_inicio,
        totalRounds: tournament.total_rounds,
        hcpCalcMode: tournament.hcp_calc_mode,
        categorias,
      },
      sinTeeIds: idsSinTee(players, courseTees, tournament.tees ?? null),
    })
  }, [tournament, players, groups, gruposCargados, courseTees, teesCargados, categorias])

  return { abierta, abrir: () => setAbierta(true), cerrar: () => setAbierta(false), lista }
}

/** Sin los tees no hay HCP ni lista de inicio: lo dicen el panel y la hoja, con las mismas palabras. */
export const TEXTO_TEES_SIN_LEER = 'No se pudieron leer los tees de la cancha.'
export const TEXTO_GRUPOS_SIN_LEER = 'No se pudieron leer los grupos.'
export const TEXTO_TEES_Y_GRUPOS_SIN_LEER = 'No se pudieron leer los tees ni los grupos.'

/**
 * Qué lectura falló para la hoja «Iniciar torneo»: sin esto, una lectura de grupos caída la dejaba en «Revisando…»
 * con el botón gris para siempre (revisión #1010). Si fallaron las dos, un solo «Reintentar» relee ambas.
 */
export function errorDeLecturaDeInicio(f: {
  tees: boolean; grupos: boolean; reintentarTees: () => void; reintentarGrupos: () => void
}): { texto: string; onReintentar: () => void } | null {
  if (f.tees && f.grupos) return { texto: TEXTO_TEES_Y_GRUPOS_SIN_LEER, onReintentar: () => { f.reintentarTees(); f.reintentarGrupos() } }
  if (f.tees) return { texto: TEXTO_TEES_SIN_LEER, onReintentar: f.reintentarTees }
  if (f.grupos) return { texto: TEXTO_GRUPOS_SIN_LEER, onReintentar: f.reintentarGrupos }
  return null
}
