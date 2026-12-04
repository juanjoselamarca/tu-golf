'use client'

import { useMemo, useState } from 'react'
import { resolveFormatoJuego } from '@/golf/formats'
import { inscritoAprobado } from '@/golf/tournament-status'
import { playerGenderOf, resolvePlayerTee, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { listaDeChequeoDeInicio, type ListaDeChequeoDeInicio } from '@/lib/data/tournaments/lista-de-chequeo-de-inicio'
import type { PlayerRow } from '@/lib/data/tournaments/players'
import type { Player, Tournament, TournamentGroup } from '../types'

/**
 * Aprobados a los que ningún tee les calza (el mismo resolver que el motor y la sección de tees). Sin tees en la
 * cancha no hay nada que elegir: nadie falta.
 */
export function idsSinTee(
  inscritos: PlayerRow[],
  courseTees: CourseTeeRow[],
  tournamentTeesGlobal: string | null,
): string[] {
  if (courseTees.length === 0) return []
  return inscritos
    .filter((p) => inscritoAprobado(p.status))
    .filter((p) => resolvePlayerTee({
      playerTeeId: p.tee_id,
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
  /** La lista con tee de cada inscrito (`listPlayers`) y los tees de la cancha; vacías si la cancha no tiene tees. */
  inscritosConTee: PlayerRow[]
  courseTees: CourseTeeRow[]
}

/** La hoja «Iniciar torneo»: abierta o no, y su lista de chequeo (null hasta leer los grupos). */
export function useHojaDeInicio({ tournament, players, groups, gruposCargados, inscritosConTee, courseTees }: Args) {
  const [abierta, setAbierta] = useState(false)
  const lista = useMemo<ListaDeChequeoDeInicio | null>(() => {
    if (!gruposCargados) return null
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
      },
      sinTeeIds: idsSinTee(inscritosConTee, courseTees, tournament.tees ?? null),
    })
  }, [tournament, players, groups, gruposCargados, inscritosConTee, courseTees])

  return { abierta, abrir: () => setAbierta(true), cerrar: () => setAbierta(false), lista }
}
