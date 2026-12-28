// src/lib/data/tournaments/motivo-para-no-iniciar.ts
//
// Por qué un torneo NO se puede iniciar todavía — fuente ÚNICA. La usan:
//   - la ruta POST /api/torneos/[slug]/start (servidor, bloquea con 400), y
//   - el panel del organizador (cliente), que muestra el MISMO motivo junto al
//     botón "Iniciar" antes de apretarlo. Antes el panel habilitaba el botón con
//     1 jugador y el motivo real llegaba como toast del 400 (caso LB OPEN: un
//     scramble con 5 jugadores, cada uno en su grupo).
//
// Módulo PURO: sin Supabase ni imports de servidor, para que el cliente lo use.

import { inscritoAprobado } from '@/golf/tournament-status'
import { isMatchPlayFormat, isSharedBallFormat, isTeamFormat } from '@/golf/formats'
import { JUGADORES_POR_MATCH } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'
import { esHandicapDelComiteValido, handicapDelComiteMaximo } from '@/golf/ronda-libre/equipos-de-club'
import { escalaDelHcpVisible, hcpVisibleEnLosHoyosQueSeJuegan } from '@/golf/torneo/hcp-visible-del-torneo'
import type { TeamHandicapConfig } from '@/golf/formats/team-handicap'
import { handicapDeEquipoCalculable, listaCorta, motivoTamanoDeEquipo, tamanoDeEquipoConfigurado } from '@/golf/torneo/gestion-en-juego'
import { puedeSalirPorElDiez } from '@/golf/torneo/tarjeta-del-grupo'
import { excedeRondasDeTorneo } from '@/golf/tournament-rounds'
import { leerHandicapDeEquipo } from '@/lib/draft/team-config-legacy'
import { esModoHcpWhs, sinIndiceEnNingunaParte, type InscritoConIndice } from '@/golf/core/compute-player-course-hcp'
import { elTeeDecideElHcp } from '@/golf/courses/jugadores-sin-tee'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { ladoDeLaCategoria, ladosDeLaCopa } from './copa'
import { conJugadores, jugadoresSinGrupo, matchCompleto, soloAprobados } from './integrantes-de-los-grupos'

export { jugadoresSinGrupo, matchCompleto, soloAprobados }
import { puedeAnotarElGrupo } from '@/golf/torneo/salidas'
import { esCopaPorEquipos } from '@/golf/torneo/copa-por-equipos'
import { jugadoresConBye, motivoDeLaLlaveParaIniciar, type CruceConGrupo } from '@/golf/torneo/llave'

/** Lo que el motivo necesita de un jugador aprobado. `StartPlayer` lo cumple. */
export interface JugadorParaIniciar {
  id: string
  /** Su cuenta, si tiene: puede ser el anotador de un grupo. */
  user_id?: string | null
  player_name?: string | null
  profiles: { name: string; indice?: number | null } | null
  /** Lo inscrito (`players.handicap_at_registration`). `undefined` = no leído: no se bloquea por esto. */
  handicap_at_registration?: number | null
  /** Su categoría: en una copa por equipos, su equipo (`motivoEquiposDeLaCopa`). */
  category_id?: string | null
}

/** Lo que el motivo necesita de un grupo de salida. `StartGroup` lo cumple. */
export interface GrupoParaIniciar {
  /** `tournament_groups.id`: el match de la llave apunta a su grupo. Con llave es obligatorio (`motivoDeLaLlave` lanza sin él). */
  id?: string
  name: string
  ronda_libre_id: string | null
  /** `jugador_ronda_id`: su fila en la tarjeta del grupo, si el grupo ya se armó. */
  players: Array<{ player_id: string; jugador_ronda_id?: string | null }>
  /** `tournament_groups.handicap_comite`: el hándicap de la pareja/equipo que escribe el comité. */
  handicap_comite?: number | null
  /** `tournament_groups.anotador_user_id`: quién anota la tarjeta del grupo. */
  anotador_user_id?: string | null
  /** `tournament_groups.tee_time`: su salida (`mismaSalida`). Sin hora (null o no leída), la salida es el propio grupo. */
  tee_time?: string | null
}

/** Lo que el motivo necesita del torneo además del formato. */
export interface TorneoParaIniciarMotivo {
  /** Hoyos de la ronda (9 o 18): si puede salir por el 10 (`motivoHoyoDeSalida`). */
  holeCount?: number | null
  /** El organizador también puede ser el anotador de un grupo. */
  organizerId?: string | null
  /** `tournaments.hoyo_inicio`. Sin el dato (lectura sin la columna), sale por el 1. */
  hoyoInicio?: number | null
  /** `tournaments.total_rounds`. Sin el dato, 1. */
  totalRounds?: number | null
  /**
   * `tournaments.hcp_calc_mode`. Una copa de 9 hoyos de bola compartida necesita WHS: el hándicap de la pareja es el de
   * los 9 que se juegan (ratings de 9, `motivoCopaDeNueveSinWhs`). `undefined` = no leído: no se bloquea por esto.
   */
  hcpCalcMode?: string | null
  /**
   * Las categorías del torneo. En match play, exactamente dos = copa por equipos (`ladosDeLaCopa`): cada match
   * enfrenta a uno de cada equipo. `undefined` = no leídas: no se bloquea por esto.
   */
  categorias?: ReadonlyArray<{ id: string; name: string }>
  /** `tournaments.modo_juego`: en neto WHS el tee decide el HCP (`motivoSinTee`). */
  modoJuego?: string | null
  /**
   * Aprobados sin NINGÚN tee resuelto (`idsSinTee`: ni el propio, ni el de su categoría, ni el del torneo; vacío si la
   * cancha no tiene tees). `undefined` = tees no leídos: no se bloquea por esto.
   */
  sinTeeIds?: readonly string[]
  /**
   * La llave, si el torneo se juega con ella (`juegaConLlave(bracket_mode)`): sus cruces, todos (vacío = sin armar).
   * `undefined` = el torneo no tiene llave o no se leyó: no se bloquea por esto y todos salen en un grupo.
   */
  llave?: { cruces: readonly CruceConGrupo[] }
}

/** Un torneo de varias rondas no se puede iniciar todavía (ver `motivoParaNoIniciar`). */
export const MOTIVO_VARIAS_RONDAS = 'Por ahora los torneos se juegan en una sola ronda. Crea uno nuevo de 1 ronda (Nuevo torneo → Duplicar) y vuelve a inscribir a los jugadores.'

/** Mínimo de aprobados para iniciar: un torneo de uno no compite contra nadie. */
export const MIN_JUGADORES_PARA_INICIAR = 2

/** El motivo cuando faltan aprobados (`MIN_JUGADORES_PARA_INICIAR`). */
export const MOTIVO_FALTAN_JUGADORES = `Se necesitan al menos ${MIN_JUGADORES_PARA_INICIAR} jugadores aprobados`

/**
 * FUENTE ÚNICA del nombre de un inscrito: el de su cuenta o, invitado sin cuenta, el que tipeó el organizador. Un
 * nombre vacío no cuenta como nombre (`||`, no `??`). `sinNombre` = qué decir si no tiene ninguno.
 */
export function nombreDelInscrito(
  p: Pick<JugadorParaIniciar, 'profiles' | 'player_name'> | null | undefined,
  sinNombre = 'Jugador',
): string {
  return p?.profiles?.name || p?.player_name || sinNombre
}

/** `nombreDelInscrito` con «Jugador», de un solo argumento: se usa en `.map(playerName)`. */
export function playerName(p: Pick<JugadorParaIniciar, 'profiles' | 'player_name'>): string {
  return nombreDelInscrito(p)
}

export { listaCorta }

/** El motivo para no iniciar con aprobados sin grupo (`jugadoresSinGrupo`). */
export function motivoSinGrupo(ungrouped: JugadorParaIniciar[]): string {
  return `Jugadores sin grupo: ${listaCorta(ungrouped.map(playerName))}. Asigna a un grupo antes de iniciar.`
}

/**
 * Con llave: que esté armada con los aprobados de ahora y que cada match de ronda 1 tenga su grupo con sus dos
 * (`motivoDeLaLlaveParaIniciar`). Sin llave (`undefined`), null: el torneo se inicia como siempre. Con llave, cada
 * grupo tiene que traer su `id` (el cruce apunta a él): sin él lanza, porque un id inventado haría pasar o fallar
 * el chequeo por accidente.
 */
export function motivoDeLaLlave(
  approvedPlayers: JugadorParaIniciar[],
  groups: GrupoParaIniciar[],
  llave: TorneoParaIniciarMotivo['llave'],
): string | null {
  if (!llave) return null
  return motivoDeLaLlaveParaIniciar(
    llave.cruces,
    approvedPlayers.map((p) => ({ id: p.id, nombre: playerName(p) })),
    groups.map((g) => {
      if (!g.id) throw new Error(`motivoDeLaLlave: el grupo "${g.name}" llegó sin id; con llave, los grupos se leen con su id`)
      return { id: g.id, nombre: g.name, jugadores: g.players.map((gp) => gp.player_id) }
    }),
  )
}

/** Los aprobados que salen a jugar en un grupo: con llave, quien pasa con bye no juega la ronda 1 (no tiene grupo). */
export function aprobadosQueSalen<T extends { id: string }>(approvedPlayers: T[], llave: TorneoParaIniciarMotivo['llave']): T[] {
  if (!llave) return approvedPlayers
  const conBye = jugadoresConBye(llave.cruces)
  return approvedPlayers.filter((p) => !conBye.has(p.id))
}

/** Grupo con tarjeta pero con algún integrante fuera de ella. */
export function grupoEnlazadoIncompleto(g: GrupoParaIniciar): boolean {
  return Boolean(g.ronda_libre_id) && g.players.some((gp) => !gp.jugador_ronda_id)
}

/**
 * Por qué no se puede iniciar (mensaje para el organizador) o `null` si se puede.
 * Pura: recibe lo ya leído de la base. `format` es el formato RESUELTO
 * (`resolveFormatoJuego`) y `groups` ya pasó por `soloAprobados`.
 */
export function motivoParaNoIniciar(
  format: string | null,
  approvedPlayers: JugadorParaIniciar[],
  groups: GrupoParaIniciar[],
  /** `tournaments.team_config` tal como está guardado (JSONB). */
  teamConfig?: unknown,
  torneo: TorneoParaIniciarMotivo = {},
): string | null {
  // Cada grupo juega en su tarjeta, que el inicio arma solo para la ronda 1: la ronda 2 no tendría dónde anotarse.
  if (excedeRondasDeTorneo(torneo.totalRounds)) return MOTIVO_VARIAS_RONDAS

  const motivoSalida = motivoHoyoDeSalida(torneo.hoyoInicio, torneo.holeCount, format)
  if (motivoSalida) return motivoSalida

  if (approvedPlayers.length < MIN_JUGADORES_PARA_INICIAR) {
    return MOTIVO_FALTAN_JUGADORES
  }

  const motivoLlave = motivoDeLaLlave(approvedPlayers, groups, torneo.llave)
  if (motivoLlave) return motivoLlave

  const ungrouped = jugadoresSinGrupo(aprobadosQueSalen(approvedPlayers, torneo.llave), groups)
  if (ungrouped.length > 0) return motivoSinGrupo(ungrouped)

  const motivoTarjetas = motivoTarjetasIncompletas(groups)
  if (motivoTarjetas) return motivoTarjetas

  const motivoMatch = motivoGruposDeMatchPlay(format, groups)
  if (motivoMatch) return motivoMatch
  const motivoEquipos = motivoEquiposDeLaCopa(format, approvedPlayers, groups, torneo.categorias)
  if (motivoEquipos) return motivoEquipos
  const motivoTee = motivoSinTee(format, approvedPlayers, torneo)
  if (motivoTee) return motivoTee
  const motivoIndice = motivoSinIndice(format, approvedPlayers, groups, torneo)
  if (motivoIndice) return motivoIndice

  // `isTeamFormat` = `isProducerTeamFormat` (teamRounds.ts es su alias).
  if (isTeamFormat(format)) {
    const handicap = leerHandicapDeEquipo(teamConfig)
    const motivoTamano = motivoTamanoDeEquipo(format, groups, tamanoDeEquipoConfigurado(teamConfig), handicap)
    if (motivoTamano) return motivoTamano
    const motivoSinWhs = motivoCopaDeNueveSinWhs(format, torneo, groups)
    if (motivoSinWhs) return motivoSinWhs
    const motivoHcp = motivoHandicapDeLosGrupos(format, groups, teamConfig, torneo)
    if (motivoHcp) return motivoHcp
  }
  return motivoAnotadores(approvedPlayers, groups, torneo.organizerId)
}

/**
 * Un grupo enlazado con un integrante fuera de la tarjeta: o lo está armando otro inicio en este momento, o viene de
 * un intento anterior al todo-o-nada. Saltarlo (ya tiene ronda) iniciaría el torneo con ese jugador sin poder anotar.
 */
export function motivoTarjetasIncompletas(groups: GrupoParaIniciar[]): string | null {
  const incompletos = groups.filter(grupoEnlazadoIncompleto)
  if (incompletos.length === 0) return null
  return `La tarjeta de ${listaCorta(incompletos.map((g) => `"${g.name}"`))} está incompleta. Si alguien más está iniciando el torneo, espera unos segundos y recarga; si sigue así, escríbenos a soporte.`
}

/**
 * El hándicap de cada pareja o equipo (formatos de equipo). El comité puede fijar el de una pareja y dejar el resto
 * calculado (por pareja, decisión 02-dic). Su número va en la escala del HCP visible y se juega tal cual: 18 hoyos, o
 * los 9 que se juegan en una copa de 9 (Juanjo 8-dic). Se arregla en «Grupos».
 */
export function motivoHandicapDeLosGrupos(
  format: string | null,
  groups: GrupoParaIniciar[],
  teamConfig: unknown,
  torneo: Pick<TorneoParaIniciarMotivo, 'holeCount'>,
): string | null {
  if (!isTeamFormat(format)) return null
  const handicap = leerHandicapDeEquipo(teamConfig)
  return hayHandicapDelComite(format, groups)
    ? motivoHandicapDelComite(groups, escalaDelHcpVisible({ hole_count: torneo.holeCount, formato_juego: format }).hoyos) ??
      motivoHandicapDeEquipo(format, groups, handicap)
    : motivoHandicapDeEquipo(format, groups, handicap)
}

/**
 * Un aprobado sin ningún tee en un torneo neto con hándicap WHS: su HCP saldría del rating general de la cancha, no del
 * tee que juega (WHS 6.1; en Hacienda Chicureo blanco, damas y varones difieren unos 8 golpes). Diseño v4 (17-dic,
 * pantalla 9): «Falta el tee de Jugador 9 · Sin tee no hay HCP para su match». Un tee sugerido (de la categoría o del
 * torneo) ya resuelve: no bloquea. Gross, HCP crudo o cancha sin tees: no bloquea.
 */
export function motivoSinTee(
  format: string | null,
  approvedPlayers: JugadorParaIniciar[],
  torneo: Pick<TorneoParaIniciarMotivo, 'hcpCalcMode' | 'modoJuego' | 'sinTeeIds'>,
): string | null {
  if (!elTeeDecideElHcp(torneo.hcpCalcMode, torneo.modoJuego)) return null
  const ids = new Set(torneo.sinTeeIds ?? [])
  const sinTee = approvedPlayers.filter((p) => ids.has(p.id))
  if (sinTee.length === 0) return null
  return `Falta el tee de ${listaCorta(sinTee.map(playerName))} · Sin tee no hay HCP para su ${isMatchPlayFormat(format) ? 'match' : 'neto'}`
}

/** ¿El hándicap reparte golpes ENTRE jugadores? Match play y equipos, en neto: sin el de uno no hay partido justo. */
const todosNecesitanIndice = (format: string | null, modoJuego: string | null | undefined): boolean =>
  modoJuego === 'neto' && (isMatchPlayFormat(format) || isTeamFormat(format))

/**
 * Match play y equipos en neto: no se inicia hasta que todos tengan índice (decisión de Juanjo, 28-dic). El de uno solo
 * decide los golpes del rival o del equipo, y no se inventa un 0 ni un 18. En neto individual es un aviso
 * (`avisoSinIndice`): ese jugador compite solo en gross. En gross no se exige nada.
 *
 * Scramble y foursome con el hándicap del equipo fijado por el comité: se juega con ese número, el de cada jugador no
 * hace falta. Un torneo ya iniciado no pasa por acá.
 */
export function motivoSinIndice(
  format: string | null,
  approvedPlayers: JugadorParaIniciar[],
  groups: GrupoParaIniciar[],
  torneo: Pick<TorneoParaIniciarMotivo, 'hcpCalcMode' | 'modoJuego'>,
): string | null {
  if (torneo.hcpCalcMode === undefined || !todosNecesitanIndice(format, torneo.modoJuego)) return null
  const conNumeroDelComite = new Set(
    isSharedBallFormat(format) ? groups.filter((g) => g.handicap_comite != null).flatMap((g) => g.players.map((x) => x.player_id)) : [],
  )
  const faltan = approvedPlayers.filter((p) => p.handicap_at_registration !== undefined && !conNumeroDelComite.has(p.id)
    && sinIndiceEnNingunaParte({ handicap_at_registration: p.handicap_at_registration, profiles: p.profiles }, torneo.hcpCalcMode))
  if (faltan.length === 0) return null
  const { enFrase } = presentacionHandicapInscrito(torneo.hcpCalcMode)
  return `Falta el ${enFrase} de ${listaCorta(faltan.map(playerName))} · Sin ${enFrase} no hay golpes para su ${isMatchPlayFormat(format) ? 'match' : 'equipo'}`
}

/**
 * Hoyo de salida. Por el 1 inicia siempre. Por el 10, solo una ronda de 9 hoyos en scramble o foursome
 * (`puedeSalirPorElDiez`): su tarjeta, el board de equipos, el par, el hándicap de equipo (ratings de la vuelta), el
 * «thru» y el countback ya usan los hoyos 10-18 (`hoyosDeLaRondaDelTorneo`). El board individual, la mejor bola, el
 * match play y el historial desde `hole_scores` todavía cuentan desde el 1, así que esos siguen frenados.
 */
export function motivoHoyoDeSalida(
  hoyoInicio: number | null | undefined,
  holeCount?: number | null,
  format?: string | null,
): string | null {
  if (hoyoInicio == null || hoyoInicio === 1) return null
  if (hoyoInicio === 10 && puedeSalirPorElDiez(holeCount, format)) return null
  return `Por ahora solo un torneo de 9 hoyos en scramble o foursome puede salir por el hoyo 10 (este está configurado para salir por el ${hoyoInicio}). Cambia el hoyo de salida a 1 para iniciarlo.`
}

/**
 * La cancha de un torneo que sale por el 10 tiene que tener cargados los hoyos que se juegan (10-18): sin ellos el par,
 * el SI y la tarjeta caerían a los de la ida o a par 4 sin aviso. `hoyosQueSeJuegan`: `hoyosDeLaRondaDelTorneo`;
 * `hoyosDeLaCancha`: los números de `course_holes` de la cancha de la ronda 1 con par y SI cargados (vacío si no tiene
 * catálogo).
 */
export function motivoCanchaSinLosHoyosDeSalida(
  hoyosQueSeJuegan: readonly number[],
  hoyosDeLaCancha: readonly number[],
): string | null {
  const cargados = new Set(hoyosDeLaCancha)
  const faltan = hoyosQueSeJuegan.filter((h) => !cargados.has(h))
  if (faltan.length === 0) return null
  const desde = hoyosQueSeJuegan[0]
  const hasta = hoyosQueSeJuegan[hoyosQueSeJuegan.length - 1]
  const cuales = faltan.length === hoyosQueSeJuegan.length ? 'no tiene ninguno con par y stroke index' : `no tiene par o stroke index en: ${faltan.join(', ')}`
  return `El torneo sale por el hoyo ${desde} y juega del ${desde} al ${hasta}, pero la cancha ${cuales}. Elige una cancha que tenga esos hoyos completos.`
}

const nombresDe = (groups: GrupoParaIniciar[]) => listaCorta(groups.map((g) => `"${g.name}"`))

/**
 * Match play: cada grupo del torneo es UN match, de exactamente 2 jugadores. Una salida con dos matches son dos grupos
 * (pueden tener el mismo anotador). Antes un grupo de 4 armaba en silencio una tarjeta stroke play
 * (`formatoDeLaTarjetaDelGrupo`) y el torneo se jugaba sin matches (QA LB Open 30-nov, N1).
 */
export function motivoGruposDeMatchPlay(format: string | null, groups: GrupoParaIniciar[]): string | null {
  if (!isMatchPlayFormat(format)) return null
  const g = conJugadores(groups).find((x) => !matchCompleto(x))
  if (!g) return null
  return `En match play cada grupo es un match de ${JUGADORES_POR_MATCH} jugadores, y "${g.name}" tiene ${g.players.length}. Arma un grupo por match: los dos matches de una salida pueden tener el mismo anotador.`
}

/** El comité escribió el hándicap de algún equipo (solo cuenta en scramble y foursome, donde el equipo tiene uno). */
/**
 * Copa por equipos (match play con dos categorías): cada match es uno de un equipo contra uno del otro. Con dos del
 * mismo equipo (o uno sin equipo) el match no le suma a nadie y la copa queda sin marcador (`copa.ts`): antes eso se
 * descubría recién en el en vivo, con el torneo ya iniciado.
 */
export function motivoEquiposDeLaCopa(
  format: string | null,
  approvedPlayers: JugadorParaIniciar[],
  groups: GrupoParaIniciar[],
  categorias: ReadonlyArray<{ id: string; name: string }> | undefined,
): string | null {
  if (!categorias || !esCopaPorEquipos(format, categorias)) return null
  const lados = ladosDeLaCopa(categorias)
  if (!lados) return null
  const porId = new Map(approvedPlayers.map((p) => [p.id, p]))
  for (const g of conJugadores(groups)) {
    const jugadores = g.players.map((x) => porId.get(x.player_id)).filter((p): p is JugadorParaIniciar => p != null)
    const sinEquipo = jugadores.find((p) => ladoDeLaCategoria(p.category_id, lados) == null)
    if (sinEquipo) return `${playerName(sinEquipo)} no tiene equipo. Elige si juega por ${lados.A.nombre} o por ${lados.B.nombre}.`
    const ladosDelMatch = jugadores.map((p) => ladoDeLaCategoria(p.category_id, lados))
    if (jugadores.length === JUGADORES_POR_MATCH && ladosDelMatch[0] === ladosDelMatch[1]) {
      const equipo = lados[ladosDelMatch[0] as 'A' | 'B'].nombre
      return `En "${g.name}" juegan dos de ${equipo}. Cada match es uno de ${lados.A.nombre} contra uno de ${lados.B.nombre}.`
    }
  }
  return null
}

export function hayHandicapDelComite(format: string | null, groups: GrupoParaIniciar[]): boolean {
  return isSharedBallFormat(format) && groups.some((g) => g.handicap_comite != null)
}

/**
 * Hándicap del comité, por pareja: el comité fija el de las parejas que quiere y el resto queda calculado (35/15).
 * Cada número escrito va en la escala del HCP visible del torneo (`hoyos`: 18, o 9 en una copa de 9 hoyos del LB
 * Open), la de `esHandicapDelComiteValido`.
 */
export function motivoHandicapDelComite(groups: GrupoParaIniciar[], hoyos: 9 | 18): string | null {
  const invalidos = conJugadores(groups).filter((g) => g.handicap_comite != null && !esHandicapDelComiteValido(g.handicap_comite, hoyos))
  if (invalidos.length === 0) return null
  const tope = handicapDelComiteMaximo(hoyos)
  return `El hándicap del comité de ${nombresDe(invalidos)} va de 0 a ${tope}, sin decimales.`
}

/**
 * Copa de 9 hoyos de bola compartida (`hcpVisibleEnLosHoyosQueSeJuegan`) sin WHS: el hándicap de la pareja se juega en
 * la escala de los 9 hoyos (excepción Juanjo 8-dic), y sin WHS la app no tiene ratings de 9 con qué calcularlo
 * (`handicapsDeEquipo` no da número). Mostrar el de 18 bajo el rótulo de 9 sería un número equivocado.
 *
 * Un solo criterio, el de `handicapsDeEquipoDelComite`: el número que escribe el comité se juega tal cual en cualquier
 * modo. Así que solo se frena por las parejas (con jugadores) que quedaron sin ese número, y el camino es escribirlo.
 * No se manda a «cambiar a WHS»: ninguna pantalla cambia el modo, y pasar de raw a WHS no convierte lo inscrito (el
 * HCP que se guardó pasaría a leerse como índice). Revisión Fable #1024, P1-A y 3ª vuelta.
 */
export function motivoCopaDeNueveSinWhs(
  format: string | null,
  torneo: Pick<TorneoParaIniciarMotivo, 'holeCount' | 'hcpCalcMode'>,
  groups: GrupoParaIniciar[],
): string | null {
  if (!isSharedBallFormat(format) || torneo.hcpCalcMode === undefined || esModoHcpWhs(torneo.hcpCalcMode)) return null
  if (!hcpVisibleEnLosHoyosQueSeJuegan({ hole_count: torneo.holeCount, formato_juego: format })) return null
  const sinNumero = conJugadores(groups).filter((g) => g.handicap_comite == null)
  if (sinNumero.length === 0) return null
  return `Este torneo de 9 hoyos no calcula el hándicap con WHS: la app no puede sacar el de los 9 hoyos de ${nombresDe(sinNumero)}. Escribe su hándicap del comité para iniciarlo.`
}

/** Ningún grupo (con jugadores) tiene anotador: cada jugador anota su fila. No impide iniciar (`motivoAnotadores`). */
export function ningunGrupoConAnotador(groups: GrupoParaIniciar[]): boolean {
  return !conJugadores(groups).some((g) => g.anotador_user_id)
}

/**
 * Anotador: todo o nada. Si un grupo tiene anotador, todos lo tienen (un grupo sin él
 * quedaría con cada jugador anotando su fila mientras los demás anotan por todos). El anotador es cualquier cuenta de
 * Golfers+ (el `admin_user_id` de la tarjeta le da permiso de anotar por todos; la FK a `profiles` garantiza que existe):
 * el organizador o alguien que no juega anotan cualquier salida; un jugador, solo la suya (`puedeAnotarElGrupo`).
 * Sin ningún anotador el torneo inicia como hasta ahora (cada jugador anota su fila). Lo vuelve obligatorio el panel
 * por etapas, que es donde se elige: exigirlo antes dejaría sin poder iniciar a todo torneo armado con el panel actual.
 */
export function motivoAnotadores(
  approvedPlayers: JugadorParaIniciar[],
  groups: GrupoParaIniciar[],
  organizerId: string | null | undefined,
): string | null {
  const grupos = conJugadores(groups)
  if (ningunGrupoConAnotador(grupos)) return null
  const sinAnotador = grupos.filter((g) => !g.anotador_user_id)
  if (sinAnotador.length > 0) {
    return `Falta el anotador de ${nombresDe(sinAnotador)}. Si un grupo tiene anotador, todos lo tienen.`
  }
  const cuentaDe = new Map(approvedPlayers.map((p) => [p.id, p.user_id ?? null]))
  const deOtraSalida = grupos.filter(
    (g) => !puedeAnotarElGrupo(g, grupos, cuentaDe, g.anotador_user_id as string, organizerId),
  )
  if (deOtraSalida.length > 0) {
    return `El anotador de ${nombresDe(deOtraSalida)} no sale con ese grupo. Elige a alguien de su salida.`
  }
  return null
}

/**
 * Scramble y foursome: cada equipo tiene que poder calcular su handicap con la
 * configuración guardada. El caso real: un personalizado de scramble definido
 * para 4 jugadores y un equipo que quedó de 3. No se inventa el % que falta ni
 * se cae al oficial en silencio (el organizador eligió otra cosa).
 */
export function motivoHandicapDeEquipo(
  format: string | null,
  groups: GrupoParaIniciar[],
  handicap: TeamHandicapConfig | null,
): string | null {
  if (!isSharedBallFormat(format)) return null
  // El que fijó el comité se juega tal cual (`handicapsDeEquipoDelComite`): no necesita que los % calcen con el equipo
  // (el trío de un scramble de parejas con % personalizados, trio-de-parejas.ts).
  const sinHandicap = groups.filter(
    (g) => g.players.length > 0 && g.handicap_comite == null && !handicapDeEquipoCalculable(format, g.players.length, handicap),
  )
  if (sinHandicap.length === 0) return null
  const primero = sinHandicap[0]
  if (
    format === 'scramble' &&
    handicap?.modo === 'personalizado' &&
    'porcentajes' in handicap &&
    Array.isArray(handicap.porcentajes) &&
    handicap.porcentajes.length !== primero.players.length
  ) {
    return `El equipo "${primero.name}" tiene ${primero.players.length} jugadores y el hándicap personalizado está definido para ${handicap.porcentajes.length}. Ajusta los porcentajes o el equipo antes de iniciar.`
  }
  return `No se puede calcular el hándicap de ${listaCorta(sinHandicap.map((g) => `"${g.name}"`))} con la configuración del torneo. Revisa el hándicap de equipo antes de iniciar.`
}

/**
 * El motivo calculado desde lo que tiene el panel del organizador: TODOS los
 * inscritos (con su `status`) y los grupos con todos sus integrantes. Filtra a
 * aprobados igual que la ruta de inicio, así el panel y el 400 dicen lo mismo.
 */
export function motivoParaNoIniciarDesdeInscritos(
  format: string | null,
  players: Array<JugadorParaIniciar & { status: string }>,
  groups: GrupoParaIniciar[],
  teamConfig?: unknown,
  torneo: TorneoParaIniciarMotivo = {},
): string | null {
  const aprobados = players.filter((p) => inscritoAprobado(p.status))
  return motivoParaNoIniciar(format, aprobados, soloAprobados(groups, aprobados), teamConfig, torneo)
}

/** Aprobado que competirá solo en gross: lo que viaja entre la ruta de inicio y el panel. */
export interface JugadorSinIndice {
  id: string
  nombre: string
}

/**
 * Torneo neto INDIVIDUAL: los aprobados sin índice en ninguna parte (`sinIndiceEnNingunaParte`). No impide iniciar: el
 * organizador los ve en la confirmación de inicio y puede iniciar igual. Vacía en gross (no se exige nada) y en match
 * play o equipos, donde no es un aviso sino un bloqueo (`motivoSinIndice`).
 */
export function jugadoresSinIndice(
  approvedPlayers: Array<JugadorParaIniciar & InscritoConIndice>,
  { format, hcpCalcMode, modoJuego }: { format: string | null; hcpCalcMode: string | null | undefined; modoJuego: string | null | undefined },
): JugadorSinIndice[] {
  if (modoJuego !== 'neto' || todosNecesitanIndice(format, modoJuego)) return []
  return approvedPlayers
    .filter((p) => sinIndiceEnNingunaParte(p, hcpCalcMode))
    .map((p) => ({ id: p.id, nombre: playerName(p) }))
}

/**
 * El aviso que acompaña la confirmación de inicio (y el 409 de la ruta para un
 * panel que no lo pidió): sin hándicap se compite solo en gross.
 *
 * Dice dónde se corrige: en la tabla de jugadores del mismo panel, tocando el hándicap del
 * jugador (`useHcpEditor`), antes o después de iniciar; en juego también está en Scoring → Resumen. Esa corrección llega al board, a la tarjeta del grupo y al
 * hándicap del equipo (`editarHandicapInscrito`; en raw, a la tarjeta de un individual
 * con cuenta no, porque ahí la tarjeta toma el índice del perfil).
 */
export function avisoSinIndice(sinIndice: JugadorSinIndice[], hcpCalcMode: string | null | undefined): string | null {
  if (sinIndice.length === 0) return null
  const nombres = listaCorta(sinIndice.map((j) => j.nombre))
  const corrige = `${sinIndice.length === 1 ? 'Corrígelo' : 'Corrígelos'} en la lista de jugadores.`
  const { enFrase } = presentacionHandicapInscrito(hcpCalcMode)
  return `Sin ${enFrase}: ${nombres}. ${sinIndice.length === 1 ? 'Compite' : 'Compiten'} solo en gross. ${corrige}`
}

/** Código del 409 de la ruta de inicio cuando hay sin índice que el organizador no vio. */
export const CODIGO_CONFIRMAR_SIN_INDICE = 'confirmar-sin-indice'

/** Los sin índice que el organizador NO vio en la confirmación (por id). */
export function sinIndiceNoVistos(sinIndice: JugadorSinIndice[], vistos: readonly string[]): JugadorSinIndice[] {
  const v = new Set(vistos)
  return sinIndice.filter((j) => !v.has(j.id))
}
