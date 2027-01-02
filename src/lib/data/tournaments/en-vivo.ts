// src/lib/data/tournaments/en-vivo.ts
//
// Datos del leaderboard EN VIVO de un torneo (`/torneo/[slug]/en-vivo`). FUENTE
// ÚNICA: la usan el server component (render inicial, con la sesión de quien mira)
// y la ruta pública cacheable `/api/torneo/[slug]/live` (polling de los
// espectadores; reemplazo de Supabase Realtime, incidente Los Leones 04-oct-2026).
//
// Sólo orquesta lecturas y delega TODO el cálculo al motor (`src/golf/`) y lo que
// ve cada visor a la regla canónica de #509 (`vista-publica.ts`), la misma que
// /torneo/[slug]:
//  - camino de RONDA LIBRE (grupos con ronda_libre_id): `boardPublicoRondaLibre` con
//    la `vistaPublica` de un visor con sesión que no juega, la misma para todos (decisión
//    de Juanjo 28-dic: sin sesión se ve el neto; match play neto: filas en gross);
//  - torneos LEGACY: `buildLeaderboardFromLegacy`, completos para cualquier visor
//    (decisión de producto 2 de #509: quedan como están).

import { desempateDelTorneo } from '@/golf/torneo/desempate-del-torneo'
import { juegaConPuntosPropios, tablaStablefordDelTorneo } from '@/golf/formats/tabla-stableford'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { HoyoDeLaTarjeta, LivePlayer, LiveTournament, LiveFormat, LiveMode, LiveTeam } from '@/app/torneo/[slug]/en-vivo/types'
import type { Player } from '@/lib/golf-data'
import type { LeerIndicesDePerfil } from '@/lib/data/indices-de-perfil-lectura'
import type { LeerNombresDePerfil } from '@/lib/data/nombres-de-perfil-lectura'
import { boardPublicoRondaLibre, torneoPublicaNetoCompleto, vistaDelTorneo, type VistaPublica } from './vista-publica'
import { torneoEnVivo } from '@/golf/tournament-live-status'
import type { EstadoPorTarjeta } from './teamLeaderboard'
import { armarEquiposDelBoard } from './equipos-del-board'
import { buildLeaderboardFromLegacy } from '@/golf/leaderboard/build-from-legacy'
import type { TournamentLeaderboardContext } from '@/golf/leaderboard/types'
import { hoyosDeLaTarjeta } from '@/golf/leaderboard/tarjeta-del-jugador'
import { redondearHandicapWHS } from '@/golf/core/stroke-index'
import { etiquetaHcpPct, hcpPctDelTorneo } from '@/golf/core/playing-handicap'
import { componenteDelLeaderboard } from '@/lib/torneo/componente-del-leaderboard'
import {
  fetchCourseHolesOLanza, fetchLegacyHcpContext, fetchLegacyPlayers, fetchRondaLibreJugadoresConCourseHcp, fetchRoundContexts, type Client,
} from './leaderboard'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { canchaDeLaFila } from '@/golf/courses/club-oficial'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import { hoyoDeSalidaEfectivo, juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'
import { captureError } from '@/lib/error-tracking'
import type { WithdrawnEntry } from '@/app/torneo/[slug]/types'
import { fetchWithdrawnPlayers, pieDeTarjetas, separarTarjetasFueraDelRanking } from './fuera-del-ranking'
import { armarCopaDelTorneo, type CopaEnVivo } from './copa'
import type { LeerCrucesDeLaLlave, LlaveEnVivo } from './llave-en-vivo'
import { llaveDelTorneoEnVivo, torneoConLlave } from './llave-en-vivo-lectura'
import { modoDeMatchPlayGuardado, type ModoDeMatchPlayGuardado } from '@/lib/draft/modos-de-match-play'
import { copaPorIniciar, formatoRealDelTorneo, seJuegaComoCopa } from '@/golf/formats'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { tournamentFollowScopes, type FollowScope } from '@/golf/notifications/tournament-follow'


const hoyosParaLaTarjeta = (hoyos: readonly HoyoDeLaTarjeta[], totalHoyos: number): HoyoDeLaTarjeta[] =>
  hoyosDeLaTarjeta(hoyos, totalHoyos).map(({ numero, par, stroke_index }) => ({ numero, par, stroke_index }))

function normalizeModo(raw: unknown): LiveMode {
  if (raw === 'neto' || raw === 'gross') return raw
  return 'gross'
}

/** Fila del torneo que necesita la vista en vivo (un solo round-trip con cancha, categorías y grupos). */
export interface TorneoEnVivoRow {
  id: string
  /** `tournaments.stableford_points` (con `*`; ausente sin la columna). Se lee con `tablaStablefordDelTorneo`. */
  stableford_points?: unknown
  /** `tournaments.desempate` (con `*`; `undefined` sin la columna). Se lee con `desempateDelTorneo`. */
  desempate: string | null | undefined
  slug: string
  name: string
  format: string | null
  formato_juego: string | null
  modo_juego: string | null
  hole_count: number | null
  /** 1 o 10 (#932). Un torneo de 9 por el 10 juega 10-18. */
  hoyo_inicio: number | null | undefined
  total_rounds: number | null
  status: string | null
  date_start: string | null
  date_end: string | null
  /** Para la audiencia de la cabecera (organizador vs espectador). */
  organizer_id: string | null
  course_id: string | null
  tees: string | null
  hcp_calc_mode: string | null
  hcp_pct: number | null
  /** `tournaments.bracket_mode` (con `*`; ausente sin la columna). Se lee con `modoDeMatchPlayGuardado`. */
  bracket_mode?: unknown
  courses: { nombre: string | null; par_total: number | null; fedegolf_club_id: number | null } | null
  categories: Array<{ id: string; name: string }> | null
  tournament_groups: Array<{ id: string; name: string; sort_order?: number | null; tee_time?: string | null; ronda_libre_id: string | null; tournament_group_players: Array<{ player_id: string; jugador_ronda_id?: string | null }> | null }> | null
}

// `*` y no la lista de columnas: `stableford_points` (20261219120000) puede no estar todavía en la base y nombrarla
// rompería el en vivo. Con `*` la tabla propia llega cuando la columna existe; si no, se puntúa con la oficial.
const TORNEO_EN_VIVO_SELECT =
  '*, ' +
  'courses(nombre, par_total, fedegolf_club_id), categories(id, name), tournament_groups(id, name, sort_order, tee_time, ronda_libre_id, tournament_group_players(player_id, jugador_ronda_id))'

/**
 * El torneo por slug. `null` = no existe (o, con el cliente anónimo, no es
 * público: RLS sólo muestra open/in_progress/closed/published). Un error de la
 * base se PROPAGA: "no pude preguntar" no es "no existe".
 */
export async function fetchTorneoEnVivoRow(supabase: Pick<SupabaseClient, 'from'>, slug: string): Promise<TorneoEnVivoRow | null> {
  const { data, error } = await supabase.from('tournaments').select(TORNEO_EN_VIVO_SELECT).eq('slug', slug).maybeSingle()
  if (error) throw error
  return (data as unknown as TorneoEnVivoRow | null) ?? null
}

export type JugadorEnVivo = LivePlayer & { group_id?: string | null; category_id?: string | null }

/** Todo lo que muestra la vista en vivo. Sólo derivados: ni course handicap ni índice de perfil. */
export interface TorneoEnVivo {
  /**
   * `vista`: qué se ve (regla canónica `vistaPublica`, la misma para todo visor): `modo`/`format` son los de la
   * vista; `modoReal` es la modalidad del torneo. `caminoRondaLibre`: torneo por tarjetas de grupo.
   */
  tournament: LiveTournament & {
    vista: VistaPublica; modoReal: LiveMode; caminoRondaLibre: boolean
    /**
     * `torneoPublicaNetoCompleto` (LB-5). Desde el 28-dic todo torneo publica su neto; se conserva para los
     * clientes que ya lo leen (limpieza aparte).
     */
    publicaNetoCompleto: boolean
    /** What can be followed (`tournamentFollowScopes`); absent in a response built before it. */
    follow?: readonly FollowScope[]
    /** `tournaments.bracket_mode`; null = uno contra uno de siempre. Ausente en una respuesta armada antes del PR 5a. */
    bracket_mode?: ModoDeMatchPlayGuardado | null
  }
  players: JugadorEnVivo[]
  teams: LiveTeam[]
  /** La tabla de equipos no se pudo armar (se reportó): la vista lo dice, nunca un 0 silencioso. */
  equiposNoDisponibles?: boolean
  /** Retirados (WD) y descalificados (DQ): fuera del ranking, al pie (#813). Sólo si hay alguno. */
  fuera?: WithdrawnEntry[]
  /**
   * Tabla individual: los hoyos con que se pinta la tarjeta de cada jugador, por ronda. `porRonda` solo trae las que se
   * juegan en otra cancha que la 1. Ausente en los demás formatos y en una respuesta armada antes de que existiera.
   */
  hoyosDeLasTarjetas?: { base: HoyoDeLaTarjeta[]; porRonda?: Record<number, HoyoDeLaTarjeta[]> }
  categories: Array<{ id: string; name: string }>
  groups: Array<{ id: string; name: string }>
  /** Match play por grupos: los matches y el marcador de la copa (LB-4). */
  copa?: CopaEnVivo
  /** Torneo con llave (`juegaConLlave`) y la llave ya armada: sus cruces por ronda (`armarLlaveEnVivo`). */
  llave?: LlaveEnVivo
  /**
   * Cuándo empezó a leerse este armado (ms, reloj del servidor). El navegador descarta una respuesta más vieja que la
   * que ya muestra (`esArmadoMasViejo`): el CDN puede servir un armado anterior después de uno nuevo.
   */
  armadoEn?: number
}

/**
 * Fila del board (`Player` del motor) proyectada a la vista en vivo. Lo que el visor no puede ver ni existe como clave
 * (sin centinelas): `hcp`/`hcpDisplay` null → sin `handicap_index`; sin `netTotal` o `stablefordTotal` → sin
 * `net_total`/`points_total`. `filasEnBruto` (match play neto, `vista.filasSoloBruto`, regla 3-dic): la fila es la del
 * gross y no lleva neto; el neto del match viaja en el match (el individual con el hándicap completo daría otros golpes).
 */
function filaEnVivo(p: Player, meta: { categoryId?: string | null; categoryName?: string; groupId?: string | null; followPlayerId?: string; filasEnBruto?: boolean }): JugadorEnVivo {
  const hcp = p.hcpDisplay ?? p.hcp
  return {
    id: p.id ?? '',
    name: p.name,
    category_name: meta.categoryName,
    scores_per_hole: p.scores.map((x) => x ?? 0),
    gross_total: p.grossTotal ?? 0,
    // Columna "HCP": el hándicap de cancha entero (`hcpDisplay`), ni el índice ni el que reparte golpes. El campo
    // conserva su nombre viejo porque hay navegadores abiertos que lo leen.
    ...(hcp != null ? { handicap_index: hcp } : {}),
    ...(p.sinIndice ? { sin_indice: true as const } : {}),
    ...(p.netTotal !== undefined && !meta.filasEnBruto ? { net_total: p.netTotal } : {}),
    ...(p.stablefordTotal !== undefined ? { points_total: p.stablefordTotal } : {}),
    vs_par: p.total,
    thru: p.holes,
    clave_empate: p.claveEmpate,
    ...(meta.filasEnBruto ? {} : { tarjeta: { hcp: p.hcp == null ? null : redondearHandicapWHS(p.hcp), ronda: p.latestRound ?? 1 } }),
    group_id: meta.groupId ?? null,
    category_id: meta.categoryId ?? null,
    ...(meta.followPlayerId ? { follow_player_id: meta.followPlayerId } : {}),
  }
}

/**
 * Arma el leaderboard en vivo del torneo `row`: uno para todo visor, con o sin sesión.
 *
 * `leerIndices` (canónica de #509, `LeerIndicesDePerfil`): el índice de los
 * jugadores con cuenta que no lo fijaron en su tarjeta. Las pantallas públicas
 * inyectan `indicesDePerfil` (servicio, server-only): sólo entra al cálculo.
 *
 * `leerNombres` (`LeerNombresDePerfil`): el nombre de esos mismos jugadores. Con el
 * cliente del request un visor anónimo recibe 0 filas de `profiles` y el board salía
 * con "Jugador" en todas las filas. Las pantallas públicas inyectan `nombresDePerfil`.
 */
export async function armarTorneoEnVivo(
  supabase: Client,
  row: TorneoEnVivoRow,
  opciones: { leerIndices: LeerIndicesDePerfil; leerNombres: LeerNombresDePerfil; leerCruces: LeerCrucesDeLaLlave },
): Promise<TorneoEnVivo> {
  // Antes de leer nada más: todo lo que este armado lee es posterior a este instante.
  const armadoEn = Date.now()
  const holeCount = row.hole_count ?? 18
  const modoReal = normalizeModo(row.modo_juego)
  // Formato real (fuente única, la misma con que el scorer decide si la tarjeta termina en la copa).
  const formatoReal = formatoRealDelTorneo(row) as LiveFormat
  const grupos = row.tournament_groups ?? []
  const caminoRondaLibre = juegaConTarjetasDeGrupo(grupos)
  const follow = tournamentFollowScopes(formatoReal, caminoRondaLibre)
  const rondaIdsDeGrupos = grupos.map((g) => g.ronda_libre_id).filter(Boolean) as string[]
  // LB-5 (D1): viaja en la respuesta para los clientes que ya lo leen; ya no cambia lo que se ve.
  const publicaNetoCompleto = caminoRondaLibre && torneoPublicaNetoCompleto({ formatoJuego: formatoReal })
  // Qué se ve (regla canónica): lo de un visor con sesión que no juega, para todos (decisión de Juanjo 28-dic).
  // Legacy: completo (decisión 2 de #509).
  const vista = vistaDelTorneo({ caminoRondaLibre, modoJuego: modoReal as ModoJuego, formatoJuego: formatoReal as FormatoJuego })

  // El par de la ronda sale del catálogo y lo necesitan las tres ramas (board
  // individual, equipos y cabecera): una sola respuesta para la misma pregunta.
  const individualHoles = row.course_id ? await fetchCourseHolesOLanza(supabase, row.course_id) : []
  const parTotal = parDeLaRondaDelTorneo(individualHoles, holeCount, row.courses?.par_total, hoyoDeSalidaEfectivo(row.hoyo_inicio, holeCount, formatoReal))
  const boardHoles = hoyosDeLaVuelta(individualHoles, holeCount)
  const ctx: TournamentLeaderboardContext = {
    parTotal,
    totalHoyos: holeCount,
    modoJuego: modoReal as ModoJuego,
    formatoJuego: formatoReal as FormatoJuego,
    courseHoles: boardHoles,
    // La tabla del torneo, la misma que usa /torneo en las dos ramas.
    tablaStableford: tablaStablefordDelTorneo(row),
    desempate: desempateDelTorneo(row),
  }

  let players: JugadorEnVivo[]
  let fuera: WithdrawnEntry[]
  let hoyosPorRonda: Record<number, HoyoDeLaTarjeta[]> = {}
  /** Estado WD/DQ por tarjeta, leído UNA vez y reusado por los equipos. */
  let porTarjeta: EstadoPorTarjeta = new Map()
  if (caminoRondaLibre) {
    // MISMA cadena que /torneo/[slug] (camino de ronda libre).
    const rondaIds = rondaIdsDeGrupos
    const grupoPorRonda = new Map(grupos.filter((g) => g.ronda_libre_id).map((g) => [g.ronda_libre_id as string, g.id]))
    const tarjetas = await fetchRondaLibreJugadoresConCourseHcp(supabase, rondaIds, parTotal, opciones.leerIndices)
    // El WD/DQ sale del ranking y va al pie con su score (#813): misma fuente que /torneo.
    const separadas = await separarTarjetasFueraDelRanking(supabase, { tournamentId: row.id, grupos, tarjetas })
    porTarjeta = separadas.porTarjeta
    fuera = pieDeTarjetas(separadas.fuera, ctx, vista, (t) => grupoPorRonda.get(t.ronda_id) ?? null)
    const rondaDeJugador = new Map(tarjetas.map((j) => [j.id, j.ronda_id]))
    // The board row is the card (`ronda_libre_jugadores.id`); a follow names the tournament player behind it.
    const playerOfCard = new Map<string, string>()
    if (follow.includes('player')) {
      for (const g of grupos) for (const gp of g.tournament_group_players ?? []) if (gp.jugador_ronda_id) playerOfCard.set(gp.jugador_ronda_id, gp.player_id)
    }
    const out = boardPublicoRondaLibre(separadas.enRanking, ctx, vista)
    players = out.players.map((p) =>
      filaEnVivo(p, {
        groupId: (p.id && grupoPorRonda.get(rondaDeJugador.get(p.id) ?? '')) || null,
        followPlayerId: p.id ? playerOfCard.get(p.id) : undefined,
        filasEnBruto: vista.filasSoloBruto,
      }))
  } else {
    // Legacy: MISMA query y MISMO motor que el board de /torneo.
    const [hcp, rounds, dbPlayers, retirados] = await Promise.all([
      fetchLegacyHcpContext(supabase, row.id),
      // Rondas en otra cancha que la 1 (vacío si no hay). Misma fuente que /torneo.
      fetchRoundContexts(supabase, row),
      fetchLegacyPlayers(supabase, row.id, opciones.leerNombres),
      // El board legacy ya los excluye; acá sólo se arma el pie (mismo que /torneo).
      fetchWithdrawnPlayers(supabase, row.id, opciones.leerNombres),
    ])
    fuera = retirados
    hoyosPorRonda = Object.fromEntries(Array.from(rounds, ([n, r]) => [n, hoyosParaLaTarjeta(r.courseHoles, r.totalHoyos)]))
    const grupoDeJugador = new Map<string, string>()
    for (const g of grupos) for (const gp of g.tournament_group_players ?? []) grupoDeJugador.set(gp.player_id, g.id)
    const metaPorId = new Map(dbPlayers.map((p) => [p.id, { categoryId: p.category_id ?? null, categoryName: p.categories?.name ?? undefined }]))
    const board = buildLeaderboardFromLegacy(dbPlayers, { ...ctx, hcp, rounds }, row.total_rounds ?? 1)
    players = board.players.map((p) =>
      filaEnVivo(p, { ...(p.id ? metaPorId.get(p.id) : {}), groupId: (p.id && grupoDeJugador.get(p.id)) || null }))
  }

  const etiquetaDelHcp = etiquetaHcpPct(hcpPctDelTorneo(row))
  const tournament: TorneoEnVivo['tournament'] = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    format: vista.formato as LiveFormat,
    modo: vista.modo as LiveMode,
    modoReal,
    vista,
    caminoRondaLibre,
    publicaNetoCompleto,
    follow,
    hole_count: holeCount,
    total_rounds: row.total_rounds ?? 1,
    par_total: parTotal,
    // Para mostrar: el club oficial con su recorrido, sin el género (igual que la ficha).
    course_name: canchaDeLaFila(row.courses) ?? undefined,
    status: row.status,
    date_start: row.date_start ?? null,
    date_end: row.date_end ?? null,
    // Fuente única de liveness (misma que /torneo): date-aware, no solo status.
    live: torneoEnVivo(row.status, row.date_start, row.date_end, new Date()),
    puntosPropios: juegaConPuntosPropios(row),
    ...(etiquetaDelHcp ? { etiquetaHcpPct: etiquetaDelHcp } : {}),
    ...(juegaConPuntosPropios(row) ? { tablaStableford: tablaStablefordDelTorneo(row) } : {}),
    // Solo si el torneo lo guardó: un torneo sin modo (todos los de antes) sale idéntico.
    ...(modoDeMatchPlayGuardado(row.bracket_mode) ? { bracket_mode: modoDeMatchPlayGuardado(row.bracket_mode) } : {}),
  }

  // Equipos: scramble/foursome = score COMPARTIDO por hoyo; best_ball = mejor bola.
  // Se arman en el modo/formato de la VISTA (el mismo para todo visor).
  let teams: LiveTeam[] = []
  // Si la lectura de equipos o de índices falla (p. ej. statement timeout en
  // profiles), NO se cae la página entera ni se publica un neto con índice 0: se
  // reporta, los equipos quedan vacíos y la vista lo dice (`equiposNoDisponibles`).
  let equiposNoDisponibles = false
  try {
    const sb = supabase as unknown as SupabaseClient
    const formato = vista.formato
    const modo = vista.modo
    if (row.course_id) {
      // MISMO armado que /torneo (`armarEquiposDelBoard`): foursome y mejor bola con DQ
      // van al pie; el WD/DQ de un equipo que sigue va marcado en su fila.
      const equipos = await armarEquiposDelBoard(sb, {
        tournamentId: row.id, formatoReal, formato, modo, desempate: ctx.desempate, courseHoles: boardHoles, parTotal,
        totalHoyos: holeCount, hoyoInicio: row.hoyo_inicio, status: row.status, leerIndices: opciones.leerIndices, porTarjeta,
      })
      if (equipos) {
        teams = equipos.live
        // Con tabla de equipos, el pie es de equipos: el WD de un scramble no compite solo.
        fuera = equipos.fuera
      }
    }
  } catch (err) {
    void captureError(err, { context: 'torneo.en-vivo.equipos', meta: { torneo: row.slug } })
    teams = []
    // Sin equipos no hay pie de equipos; el individual tampoco aplica a un formato de equipos.
    fuera = []
    equiposNoDisponibles = true
  }

  // Copa (LB-4): cada grupo es un match. Un error LANZA (la ruta responde 503 y el navegador
  // conserva lo último bueno): un marcador con un match de menos sería un resultado incorrecto.
  // Antes de «Iniciar torneo» (sin tarjetas): el 0 a 0 y lo que hay en juego (`armarCopaPorIniciar`).
  // Con llave no se arma la copa (5b): los mismos matches se leen una vez, como cruces de la llave.
  const conLlave = torneoConLlave(formatoReal, row.bracket_mode)
  const copa = !conLlave && (seJuegaComoCopa({ formato: formatoReal, caminoRondaLibre, netoVisible: !vista.sinNeto })
    || copaPorIniciar({ formato: formatoReal, sinEmpezar: torneoSinEmpezar(row.status), caminoRondaLibre, grupos: grupos.length }))
    ? await armarCopaDelTorneo(supabase as unknown as SupabaseClient, row, opciones.leerIndices)
    : undefined

  // Llave (PR 5a): los cruces por ronda. Un error LANZA, como la copa (una llave con un match de menos mentiría).
  const llave = await llaveDelTorneoEnVivo(supabase as unknown as SupabaseClient, row, formatoReal, {
    leerCruces: opciones.leerCruces, leerNombres: opciones.leerNombres, leerIndices: opciones.leerIndices, conDetalle: !vista.sinNeto,
  })

  return {
    tournament,
    players,
    teams,
    ...(componenteDelLeaderboard(vista.formato, { copa: !!copa, bracketMode: tournament.bracket_mode }) === 'individual'
      ? { hoyosDeLasTarjetas: { base: hoyosParaLaTarjeta(boardHoles, holeCount), ...(Object.keys(hoyosPorRonda).length > 0 ? { porRonda: hoyosPorRonda } : {}) } }
      : {}),
    ...(copa ? { copa } : {}),
    ...(llave ? { llave } : {}),
    ...(equiposNoDisponibles ? { equiposNoDisponibles } : {}),
    ...(fuera.length > 0 ? { fuera } : {}),
    categories: row.categories ?? [],
    groups: grupos.map((g) => ({ id: g.id, name: g.name })),
    armadoEn,
  }
}
