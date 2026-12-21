// hooks/usePropuestaDeEquipos.ts
//
// Pantalla 12 del diseño v4: al cerrar la inscripción de un torneo por equipos (no copa) la app propone los equipos con
// su HCP, su salida y quién anota. No escribe nada: «Usar estos equipos» es `useArmadoRapido.armarGrupos` con la huella
// y la elección del trío, y corre la misma `propuestaDeEquipos`. El HCP lo da el servidor con la cuenta del inicio.

import { useMemo, useState } from 'react'
import { isMatchPlayFormat, isSharedBallFormat, isTeamFormat, resolveFormatoJuego } from '@/golf/formats'
import { maxJugadoresDelGrupo } from '@/golf/torneo/gestion-en-juego'
import { unidadDelGrupo } from '@/golf/torneo/salidas'
import { inscritoAprobado } from '@/golf/tournament-status'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import type { Player, Tournament, TournamentGroup } from '../types'
import { filasDeLosEquipos, type FilaDelEquipoPropuesto } from './equiposPropuestos'
import { huellaDeLosEquipos, propuestaDeEquipos, type EleccionDelTrio, type PropuestaDeEquipos } from './propuestaDeEquipos'
import { trioConAsignacionOficial } from './terceroEnLaPareja'
import { useHandicapDeEquiposPropuestos, type HcpDeLosEquipos } from './useHandicapDeEquiposPropuestos'

type TorneoDelArmado = Pick<Tournament, 'format' | 'formato_juego' | 'team_config'>

/**
 * De a cuántos es un equipo y cómo se llama («pareja» / «equipo»), como lo arma «Armar parejas» (`ArmarGrupos`). null =
 * no es un torneo por equipos (o es una copa, que arma matches).
 */
export function equipoDelArmado(t: TorneoDelArmado): { tamano: number; unidad: { uno: string; varios: string } } | null {
  const formato = resolveFormatoJuego(t)
  if (!isTeamFormat(t.format) || isMatchPlayFormat(formato)) return null
  const tamano = tamanoDelEquipoDelArmado(formato, t.team_config)
  return { tamano, unidad: unidadDelGrupo(false, true, tamano) }
}

/** De a cuántos se arma un equipo: el tamaño configurado si el formato lo admite (sin el trío, que se elige aparte). */
export function tamanoDelEquipoDelArmado(formato: string, teamConfig: TorneoDelArmado['team_config']): number {
  const size = teamConfig?.size ?? null
  return maxJugadoresDelGrupo(formato, size) ?? size ?? 2
}

interface Args {
  tournament: Pick<Tournament, 'slug' | 'format' | 'formato_juego' | 'team_config' | 'hcp_calc_mode' | 'organizer_id' | 'date_start'>
  players: Player[]
  groups: TournamentGroup[]
  horario: { inicio: string; intervalo: number; porSalida: number }
  /** Los grupos se pueden rearmar (antes de iniciar, sin grupos fijos, grupos leídos). */
  activo: boolean
  /** Nombre por cuenta que ya conoce el panel (`useAnotadorDeGrupos().nombres`): el anotador que no juega. */
  nombresDeAnotadores: ReadonlyMap<string, string> | null
  /** `firmaDeParejas`: cambia con lo que mueve el HCP (índices, tees…); el HCP se relee. */
  firma: string
}

export interface PropuestaDeEquiposDelPanel {
  propuesta: PropuestaDeEquipos
  /** `huellaDeLosEquipos`: «Usar estos equipos» la compara con la de la lista recién leída. */
  huella: string
  filas: FilaDelEquipoPropuesto[]
  hcp: HcpDeLosEquipos
  /** Bola compartida (`isSharedBallFormat`): el equipo tiene HCP y va su columna. En mejor bola, ni columna ni aviso. */
  conHcp: boolean
  reintentarHcp: () => void
  unidad: { uno: string; varios: string }
  tamano: number
  eleccion: EleccionDelTrio
  elegir: (e: EleccionDelTrio) => void
  /** El trío juega con 30/20/10 (si no, su HCP va a mano). */
  conOficial: boolean
  aprobados: number
}

/** null = nada que proponer (no es por equipos, no se puede rearmar o no alcanza para un equipo). */
export function usePropuestaDeEquipos(a: Args): PropuestaDeEquiposDelPanel | null {
  const { tournament, players, groups, horario, activo, nombresDeAnotadores, firma } = a
  const { inicio, intervalo, porSalida } = horario
  // La elección vale para ESE jugador: si el que quedó sin pareja cambia, vuelve la pregunta.
  const [elegido, setElegido] = useState<{ jugador: string; eleccion: EleccionDelTrio } | null>(null)
  const equipo = equipoDelArmado(tournament)

  const base = useMemo(() => {
    if (!activo || !equipo) return null
    const sinElegir = propuestaDeEquipos(players, groups, tournament, { tamano: equipo.tamano, unidad: equipo.unidad.uno, horario: { inicio, intervalo, porSalida }, eleccion: null })
    if (sinElegir.equipos.length === 0) return null
    const candidato = sinElegir.candidatoAlTrio?.id ?? null
    const eleccion = candidato && elegido?.jugador === candidato ? elegido.eleccion : null
    const propuesta = eleccion ? propuestaDeEquipos(players, groups, tournament, { tamano: equipo.tamano, unidad: equipo.unidad.uno, horario: { inicio, intervalo, porSalida }, eleccion }) : sinElegir
    return { propuesta, eleccion, candidato }
    // `equipo` sale de `tournament` (format, formato_juego, team_config).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, players, groups, tournament.format, tournament.formato_juego, tournament.team_config, tournament.hcp_calc_mode, tournament.organizer_id, tournament.date_start, inicio, intervalo, porSalida, elegido])

  const integrantes = useMemo(() => base?.propuesta.equipos.map((e) => e.jugadores.map((j) => j.id)) ?? [], [base])
  // Solo la bola compartida tiene HCP de equipo: en mejor bola cada uno juega con el suyo y no se pide nada.
  const conColumna = isSharedBallFormat(resolveFormatoJuego(tournament))
  const { hcp, reintentar } = useHandicapDeEquiposPropuestos({ slug: tournament.slug, equipos: integrantes, firma, activo: base != null, conColumna })

  return useMemo(() => {
    if (!base || !equipo) return null
    const aprobados = players.filter((p) => inscritoAprobado(p.status))
    const nombrePorCuenta = new Map(aprobados.filter((p) => p.user_id).map((p) => [p.user_id as string, nombreDelInscrito(p)]))
    const filas = filasDeLosEquipos(base.propuesta, hcp, {
      nombreDeCuenta: (u) => nombrePorCuenta.get(u) ?? (u !== tournament.organizer_id ? nombresDeAnotadores?.get(u) ?? null : null),
      organizerId: tournament.organizer_id,
    })
    const candidato = base.candidato
    return {
      propuesta: base.propuesta, huella: huellaDeLosEquipos(base.propuesta), filas, hcp, conHcp: conColumna, reintentarHcp: reintentar,
      unidad: equipo.unidad, tamano: equipo.tamano, eleccion: base.eleccion,
      elegir: (e: EleccionDelTrio) => setElegido(candidato ? { jugador: candidato, eleccion: e } : null),
      conOficial: trioConAsignacionOficial(tournament.team_config), aprobados: aprobados.length,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, hcp, conColumna, reintentar, players, nombresDeAnotadores, tournament.organizer_id, tournament.team_config])
}
