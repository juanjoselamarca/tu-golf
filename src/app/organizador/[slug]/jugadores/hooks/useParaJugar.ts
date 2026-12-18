'use client'

import { useMemo } from 'react'
import { modoDeJuego } from '@/golf/core/rules'
import { isMatchPlayFormat, isTeamFormat, resolveFormatoJuego } from '@/golf/formats'
import { MITAD_DE_LA_TARJETA, ROTULO_DEL_NUEVE, nueveQueSeJuega } from '@/golf/torneo/nueve-del-torneo'
import { inscritoAprobado } from '@/golf/tournament-status'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { teesPorConfirmar } from '@/golf/courses/tee-sugerido'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { ladoDeLaCategoria, ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import type { ListaDeChequeoDeInicio } from '@/lib/data/tournaments/lista-de-chequeo-de-inicio'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import {
  avanceParaJugar, filasParaJugar, sePuedeIniciar, teesEsperanElCierre, type EntradaParaJugar, type FilaParaJugar,
} from '@/lib/data/tournaments/para-jugar'
import type { Player, Tournament, TournamentGroup } from '../types'
import { elTeeDecideElHcp, idsSinTee } from '@/golf/courses/jugadores-sin-tee'

export interface ArgsParaJugar {
  tournament: Pick<Tournament, 'format' | 'formato_juego' | 'modo_juego' | 'hcp_calc_mode' | 'hole_count' | 'hoyo_inicio' | 'max_players' | 'tees' | 'team_config'>
  status: string
  /** La lista de chequeo de `useHojaDeInicio`; null mientras se leen grupos y tees. */
  lista: ListaDeChequeoDeInicio | null
  players: Player[]
  groups: TournamentGroup[]
  categorias: ReadonlyArray<{ id: string; name: string }>
  courseTees: CourseTeeRow[]
  /** Torneo de un evento de dos formatos: la lista la arma el comité (`inscribeElComite`). */
  inscribeElComite: boolean
  /** Matches que la app propone (`usePropuestaDeMatches`); 0 = ninguna propuesta. */
  propuestos: number
}

/** Aprobados que ocupan el cupo y si ya lo llenaron (sin cupo, nunca). */
export function cupoDelTorneo(maxPlayers: number | null | undefined, players: ReadonlyArray<Pick<Player, 'status'>>) {
  const aprobados = players.filter((p) => inscritoAprobado(p.status)).length
  const cupo = maxPlayers != null && maxPlayers > 0 ? maxPlayers : null
  return { aprobados, cupo, lleno: cupo != null && aprobados >= cupo }
}

/** «Front 9 · Out» / «Back 9 · In» con 9 hoyos (los que juega la tarjeta); null con 18. */
export function nueveDelTorneo(t: Pick<Tournament, 'hole_count' | 'hoyo_inicio' | 'formato_juego' | 'format'>): string | null {
  const nueve = nueveQueSeJuega(t)
  return nueve ? `${ROTULO_DEL_NUEVE[nueve]} · ${MITAD_DE_LA_TARJETA[nueve]}` : null
}

/**
 * Lo que necesita `filasParaJugar`, leído del panel. No decide nada: el formato, los equipos, las horas y quién falta
 * de tee salen de las mismas fuentes que el resto del panel. La primera salida y el intervalo del torneo todavía no
 * existen (llegan con el paso «Lo básico»): null.
 */
export function entradaParaJugar(a: ArgsParaJugar & { lista: ListaDeChequeoDeInicio }): EntradaParaJugar {
  const format = resolveFormatoJuego(a.tournament)
  const esMatch = isMatchPlayFormat(format)
  const aprobados = a.players.filter((p) => inscritoAprobado(p.status))
  const lados = esMatch ? ladosDeLaCopa(a.categorias) : null
  const conJugadores = a.groups.filter((g) => g.players.length > 0)
  const sinTee = new Set(idsSinTee(a.players, a.courseTees, a.tournament.tees ?? null))
  const quienInscribe = a.inscribeElComite ? 'comite' : 'jugadores'
  return {
    lista: a.lista,
    format,
    modo: modoDeJuego(a.tournament.modo_juego),
    esMatch,
    esEquipo: isTeamFormat(format),
    nueve: nueveDelTorneo(a.tournament),
    quienInscribe,
    inscripcionAbierta: a.status === 'open' && quienInscribe === 'jugadores' && !cupoDelTorneo(a.tournament.max_players, a.players).lleno,
    equipos: lados ? (['A', 'B'] as const).map((l) => ({
      nombre: lados[l].nombre,
      lado: l === 'A' ? 'a' as const : 'b' as const,
      jugadores: aprobados.filter((p) => ladoDeLaCategoria(p.category_id, lados) === l).length,
    })) : null,
    armados: conJugadores.length,
    horasDeSalida: conJugadores.map((g) => horaDeSalidaEnChile(g.tee_time)).filter((h): h is string => h != null).sort(),
    primeraSalida: null,
    intervaloMin: null,
    // Los que juegan el tee de su categoría o el del torneo sin que el organizador lo confirmara (`teesPorConfirmar`,
    // la misma fuente que el botón «Confirmar los N sugeridos» de la lista): no bloquean, quedan «por confirmar».
    teesSugeridos: teesPorConfirmar(a.players, { tournamentTeesGlobal: a.tournament.tees ?? null, courseTees: a.courseTees }).length,
    sinTee: aprobados.filter((p) => sinTee.has(p.id)).map((p) => nombreDelInscrito(p)),
    propuestos: a.propuestos,
    teeDecideElHcp: elTeeDecideElHcp(a.tournament.hcp_calc_mode, a.tournament.modo_juego),
  }
}

export interface ParaJugar {
  filas: FilaParaJugar[]
  avance: { listas: number; total: number }
  sePuedeIniciar: boolean
  /** La inscripción con link sigue abierta y no hay nada armado: los tees se confirman al cerrarla (`teesEsperanElCierre`). */
  teesEsperanElCierre: boolean
}

/** Las filas de «Para jugar» del panel; null mientras la lista de chequeo no está leída. */
export function useParaJugar(a: ArgsParaJugar): ParaJugar | null {
  const { tournament, status, lista, players, groups, categorias, courseTees, inscribeElComite, propuestos } = a
  return useMemo(() => {
    if (!lista) return null
    const entrada = entradaParaJugar({ tournament, status, lista, players, groups, categorias, courseTees, inscribeElComite, propuestos })
    const filas = filasParaJugar(entrada)
    return { filas, avance: avanceParaJugar(filas), sePuedeIniciar: sePuedeIniciar(filas), teesEsperanElCierre: teesEsperanElCierre(entrada) }
  }, [tournament, status, lista, players, groups, categorias, courseTees, inscribeElComite, propuestos])
}
