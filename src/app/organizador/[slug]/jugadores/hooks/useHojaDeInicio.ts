'use client'

import { useMemo, useState } from 'react'
import { resolveFormatoJuego } from '@/golf/formats'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { idsSinTee } from '@/golf/courses/jugadores-sin-tee'
import { listaDeChequeoDeInicio, type ListaDeChequeoDeInicio } from '@/lib/data/tournaments/lista-de-chequeo-de-inicio'
import type { CruceConGrupo } from '@/golf/torneo/llave'
import type { Player, Tournament, TournamentGroup } from '../types'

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
  /**
   * Los cruces de la llave (`useCrucesDeLaLlave`), si el torneo se juega con ella: la lista dice si falta armarla.
   * Sin llave, omitir. `llaveCargada: false` = todavía no se leyó: la lista espera, como con los grupos y los tees.
   */
  llave?: { cruces: readonly CruceConGrupo[] }
  llaveCargada?: boolean
  /** Al abrir la hoja (p. ej. releer la llave: se pudo armar en otra pestaña o en otro teléfono). */
  alAbrir?: () => unknown
}

/** La hoja «Iniciar torneo»: abierta o no, y su lista de chequeo (null hasta leer los grupos y los tees). */
export function useHojaDeInicio({
  tournament, players, groups, gruposCargados, courseTees, teesCargados, categorias, llave, llaveCargada = true, alAbrir,
}: Args) {
  const [abierta, setAbierta] = useState(false)
  const lista = useMemo<ListaDeChequeoDeInicio | null>(() => {
    if (!gruposCargados || !teesCargados || !llaveCargada) return null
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
        modoJuego: tournament.modo_juego,
        categorias,
        llave,
      },
      sinTeeIds: idsSinTee(players, courseTees, tournament.tees ?? null),
    })
  }, [tournament, players, groups, gruposCargados, courseTees, teesCargados, categorias, llave, llaveCargada])

  return { abierta, abrir: () => { void alAbrir?.(); setAbierta(true) }, cerrar: () => setAbierta(false), lista }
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
