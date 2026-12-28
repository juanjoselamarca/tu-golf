/**
 * src/lib/push/round-snapshot.ts — la ronda como la ve el push, leída de la BD.
 *
 * /api/push/round-update NO confía en scores que mande el cliente: el scorer
 * mandaba un snapshot viejo (bug f6cca8e3) y cualquier usuario logueado podía
 * empujar puntajes inventados a los seguidores de una ronda ajena. Acá se lee
 * la verdad (rondas_libres + par por hoyo) y se calcula con la fuente única
 * (calcularScoreRonda vía buildRoundUpdatePlayers; standings canónicos de
 * equipos para scramble/foursome, cuyo score vive en ronda_equipos).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchHoyosDeLaRondaLibre } from '@/lib/data/course-holes'
import { fetchEquiposDeRondas } from '@/lib/data/ronda-libre'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { hoyosDelMotor, isSharedBallFormat } from '@/golf/formats'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import { buildRoundUpdatePlayers } from '@/golf/notifications/round-update-payload'
import type { TeamRow } from '@/golf/notifications/team-notification'
import { buildTeamRows, type TeamHole } from '@/golf/notifications/team-rows'
import type { SpectatorPlayer } from '@/golf/notifications/spectator'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { anotadoresDeEquipos, equiposQueAnota } from '@/golf/ronda-libre/anotador-de-equipo'
import type { HandicapOrigen } from '@/golf/ronda-libre/equipos-de-club'
import { netoEnVivoDeLaTarjeta } from '@/golf/leaderboard/neto-en-vivo'
import { hoyosCerradosDeLaRonda } from '@/golf/ronda-libre/hoyos-cerrados-del-grupo'
import { retirosDeLaTarjetaDeTorneo, type RetirosDeLaTarjeta } from '@/golf/ronda-libre/retiros-de-torneo'
import { retirosDesdeLaBase, type FilaRetiro } from '@/golf/ronda-libre/juego-de-la-ronda'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import type { Equipo } from '@/lib/ronda/team-ranking'
import { fetchTorneoDeLaTarjeta, type TorneoDeLaTarjetaEnElScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { captureError } from '@/lib/error-tracking'
import type { Audience } from './watchers'

/** Quiénes pueden disparar el push de esta ronda. */
export interface RoundParticipants {
  creadorId: string | null
  adminUserId: string | null
  playerUserIds: string[]
  /** ids de ronda_libre_jugadores: un invitado sin cuenta prueba con el suyo. */
  playerIds: string[]
  /**
   * Cuentas que anotan un equipo desde su celular (un celular por equipo, `anotadoresDeEquipos`): no son jugadores
   * de la ronda pero escriben su equipo. Vacío en cualquier otra ronda.
   */
  teamScorerUserIds: string[]
}

/**
 * Lo mínimo para decidir si un request puede empujar la ronda: estado y
 * participantes. Se lee ANTES de cobrar el límite por ronda y de armar el
 * snapshot completo — un no-participante con el código no gasta el
 * presupuesto de push del que anota (review #449 M2).
 */
export interface RoundPushAccess {
  /** `is_ronda_manager` of a caller that is not a participant (a tournament admin). */
  rondaId: string
  estado: string
  participants: RoundParticipants
}

/** The teams of a shared-ball round (scramble, foursome): each one is notified on its own. */
export interface RoundPushTeams {
  /** When this snapshot started reading: the service worker never replaces a newer one with it. */
  version: number
  /** What each audience may see: without an account, only the gross when the net of the round is not public. */
  rows: Record<Audience, TeamRow[]>
  /**
   * Teams scored from the phone that asks. With one phone per team, the hole of another team may be half entered: only
   * its own phone closes it. Every team when the phone is not known (a guest, an admin).
   */
  scoredByCaller: ReadonlySet<string>
}

export interface RoundPushSnapshot extends RoundPushAccess {
  codigo: string
  courseName: string
  holes: number
  /** Empty in a shared-ball round: its score belongs to `teams`. */
  players: SpectatorPlayer[]
  teams: RoundPushTeams | null
  /** Timba y Skins no se ordenan por golpes en el aviso (`buildSpectatorNotification`). */
  formato: string | null
  /** Hoyos que cerró todo el grupo: el «Thru» del aviso y el candado de un aviso por hoyo (`pushRoundUpdate`). */
  hoyosCerrados: number
}

interface AccessRow {
  id: string
  estado: string | null
  creador_id: string | null
  admin_user_id: string | null
  admin_mode: boolean | null
  formato_juego: string | null
  ronda_libre_jugadores: Array<{ id: string; user_id: string | null }> | null
  ronda_equipos: Array<{ id: string; handicap_origen: HandicapOrigen | null; anotador_user_id: string | null }> | null
}

/** Columnas de la ronda que deciden quién puede disparar el push, salvo los jugadores (las lee también el snapshot). */
const COLUMNAS_ACCESO = 'estado, creador_id, admin_user_id, admin_mode, formato_juego, ronda_equipos(id, handicap_origen, anotador_user_id)'

function participantsOf(row: AccessRow): RoundParticipants {
  const jugadores = row.ronda_libre_jugadores ?? []
  return {
    creadorId: row.creador_id ?? null,
    adminUserId: row.admin_user_id ?? null,
    playerUserIds: jugadores.map(j => j.user_id).filter((id): id is string => !!id),
    playerIds: jugadores.map(j => j.id),
    teamScorerUserIds: anotadoresDeEquipos(row, row.ronda_equipos ?? []),
  }
}

/**
 * Un error de la lectura NO es «la ronda no existe»: se lanza (los llamadores lo reportan con captureError y responden
 * 500). Antes se ignoraba y cualquier falla (p. ej. una columna de ronda_equipos que la base todavía no tiene)
 * terminaba en un 404 silencioso: el aviso a los seguidores dejaba de salir sin que nadie lo viera.
 */
function lanzarSiFallo(error: { message?: string; code?: string } | null, que: string): void {
  if (error) throw new Error(`${que}: ${error.code ?? ''} ${error.message ?? 'error de lectura'}`.trim())
}

export async function loadRoundAccess(admin: SupabaseClient, codigo: string): Promise<RoundPushAccess | null> {
  const { data, error } = await admin
    .from('rondas_libres')
    .select(`id, ${COLUMNAS_ACCESO}, ronda_libre_jugadores(id, user_id)`)
    .eq('codigo', codigo)
    .maybeSingle()
  lanzarSiFallo(error, 'loadRoundAccess')
  if (!data) return null
  const row = data as unknown as AccessRow
  return { rondaId: row.id, estado: row.estado ?? 'en_curso', participants: participantsOf(row) }
}

interface RondaRow extends AccessRow {
  codigo: string
  course_name: string | null
  course_id: string | null
  holes: number | null
  hoyo_inicio: number | null
  estado: string | null
  formato_juego: string | null
  modo_juego: string | null
  creador_id: string | null
  admin_user_id: string | null
  recorridos: string[] | null
  ronda_libre_jugadores: Array<{ id: string; nombre: string | null; user_id: string | null; scores: Record<string, number> | null; fuera_del_hoyo: unknown; handicap: number | null; handicap_de_inscripcion: boolean | null }> | null
}

function teamsScoredBy(ronda: RondaRow, equipos: readonly Equipo[], userId: string | null | undefined): ReadonlySet<string> {
  const scorerOf = new Map((ronda.ronda_equipos ?? []).map(e => [e.id, e.anotador_user_id]))
  const own = equiposQueAnota(ronda, equipos.map(e => ({ ...e, anotador_user_id: scorerOf.get(e.id) ?? null })), userId)
  return new Set((own.length > 0 ? own : equipos).map(e => e.id))
}

const SIN_RETIROS: RetirosDeLaTarjeta = { jugadores: {}, equipos: {} }

/**
 * El torneo de la tarjeta (sus WD y el neto en vivo de la copa) y quién ya no juega, para que un retirado no frene el resumen por hoyo: el retiro de la Timba o el Skins y el WD/DQ
 * de un torneo (en todo formato: un WD nunca frena el aviso). Si la lectura falla, el aviso sale igual y el retirado
 * frena el resumen hasta el resultado final.
 */
async function torneoYRetirosDeLaRonda(
  admin: SupabaseClient,
  rondaId: string,
  formato: string,
  tarjetas: Omit<Parameters<typeof retirosDeLaTarjetaDeTorneo>[0], 'fuera'>,
): Promise<{ torneo: TorneoDeLaTarjetaEnElScorer | null; retiros: RetirosDeLaTarjeta }> {
  try {
    if (esJuegoConPlata(formato)) {
      const { data, error } = await admin.from('ronda_libre_retiros').select('jugador_id, desde_hoyo').eq('ronda_id', rondaId)
      if (error) throw error
      const ids = new Set(tarjetas.jugadores.map(j => j.id))
      return { torneo: null, retiros: { jugadores: retirosDesdeLaBase((data ?? []) as FilaRetiro[], ids), equipos: {} } }
    }
    const torneo = await fetchTorneoDeLaTarjeta(admin, rondaId)
    const fuera = new Set((torneo?.inscritos ?? []).filter(i => i.fuera != null).map(i => i.jugadorRondaId))
    return { torneo, retiros: retirosDeLaTarjetaDeTorneo({ fuera, ...tarjetas }) }
  } catch (err) {
    void captureError(err, { context: 'push.round-snapshot.retiros', level: 'warning', meta: { rondaId } })
    return { torneo: null, retiros: SIN_RETIROS }
  }
}

/** `scorerUserId`: the account that asks, to know which teams its phone scores (`RoundPushTeams.scoredByCaller`). */
export async function loadRoundForPush(admin: SupabaseClient, codigo: string, scorerUserId?: string | null): Promise<RoundPushSnapshot | null> {
  const version = Date.now()
  const { data, error } = await admin
    .from('rondas_libres')
    .select(`id, codigo, course_name, course_id, holes, hoyo_inicio, modo_juego, recorridos, ronda_libre_jugadores(id, nombre, user_id, scores, fuera_del_hoyo, handicap, handicap_de_inscripcion), ${COLUMNAS_ACCESO}`)
    .eq('codigo', codigo)
    .maybeSingle()
  lanzarSiFallo(error, 'loadRoundForPush')
  if (!data) return null

  const ronda = data as unknown as RondaRow
  const holes = ronda.holes ?? 18
  const jugadoresRaw = ronda.ronda_libre_jugadores ?? []

  // Los hoyos de la RONDA salen de la fuente única (src/golf/courses/vueltas):
  // cancha de 9 jugada a 18 = dos vueltas (el hoyo 12 tiene el par del 3), sin
  // catálogo = par 4 y SI = número. Antes se usaba el catálogo tal cual y una
  // ronda de 18 en cancha de 9 puntuaba la segunda vuelta a par 4 (review I-1).
  // A net shared-ball round tells the net of each team, spread hole by hole with the SI: a read that fails stops the
  // push (it is never told with an invented SI). Without holes in its course it is told in gross, like the page.
  const modo = (ronda.modo_juego ?? 'gross') as ModoJuego
  const formato = (ronda.formato_juego ?? 'stroke_play') as FormatoJuego
  const bolaCompartida = isSharedBallFormat(formato)
  const netoDeEquipos = bolaCompartida && modo === 'neto'
  const catalogo = await fetchHoyosDeLaRondaLibre(admin, ronda, 'numero, par, stroke_index', { lanzarSiFalla: netoDeEquipos })
  // Sólo los hoyos DE ESTA RONDA (una de 9 desde el 10 juega 10..18; hoyosDeLaVuelta
  // devuelve la cancha entera a propósito), con los MISMOS respaldos que el marcador
  // (hoyosDelMotor: par 4 y SI = número). Filtrar la vuelta por los hoyos jugados
  // dejaba vacío un scramble del back-9 sin catálogo (la vuelta neutra es 1..9) y el
  // push decía "Aún sin puntajes" toda la ronda (review PR #634, 2ª vuelta I-2).
  const hoyos = hoyosDeLaRonda(ronda.hoyo_inicio, holes)
  const porNumero = new Map(hoyosDeLaVuelta(catalogo, holes).map(h => [h.numero, h]))
  const teamHoles: TeamHole[] = hoyosDelMotor(hoyos, h => porNumero.get(h)?.par, h => porNumero.get(h)?.stroke_index)
  const parMap: Record<number, number> = {}
  for (const h of teamHoles) parMap[h.numero] = h.par

  const jugadores = jugadoresRaw.map(j => ({ id: j.id, nombre: j.nombre ?? 'Jugador' }))
  const scores: Record<string, Record<string, number>> = {}
  for (const j of jugadoresRaw) scores[j.id] = j.scores ?? {}
  const equipos: Equipo[] = bolaCompartida ? (await fetchEquiposDeRondas(admin, [ronda.id])).get(ronda.id) ?? [] : []
  const players: SpectatorPlayer[] = bolaCompartida ? [] : buildRoundUpdatePlayers({ jugadores, scores, parMap, totalHoles: holes, hoyos })
  const { torneo, retiros } = await torneoYRetirosDeLaRonda(admin, ronda.id, formato, { ordenHoyos: hoyos, jugadores, scores, equipos })
  const hoyosCerrados = hoyosCerradosDeLaRonda({
    formato, hoyoInicio: ronda.hoyo_inicio, holes, jugadores: jugadoresRaw, equipos, retiros: retiros.jugadores, equiposRetirados: retiros.equipos,
  })

  const teamRows = (modo: ModoJuego) =>
    buildTeamRows({ equipos, holes: teamHoles, formato, modo, netoEnVivoConHcpCompleto: netoEnVivoDeLaTarjeta(torneo, modo) })
  // A follower without an account reads the same as one with it: the page of the round shows them the net too
  // (`datosRondaLibrePublicos`, decision of 28-dec). Its course without holes (no SI) is the one net the page cannot
  // build (`netoPublicoSinLeer: 'hoyos'`): everybody reads the gross table, and the push says so.
  const sinSi = netoDeEquipos && !!ronda.course_id && catalogo.length === 0
  const rows = !bolaCompartida ? [] : sinSi ? teamRows('gross').map(r => ({ ...r, netHidden: true })) : teamRows(modo)

  return {
    rondaId: ronda.id,
    codigo: ronda.codigo,
    courseName: ronda.course_name ?? 'Cancha',
    holes,
    estado: ronda.estado ?? 'en_curso',
    players,
    teams: bolaCompartida
      ? { version, rows: { user: rows, device: rows }, scoredByCaller: teamsScoredBy(ronda, equipos, scorerUserId) }
      : null,
    formato: ronda.formato_juego,
    hoyosCerrados,
    participants: participantsOf(ronda),
  }
}

/**
 * Creador, admin de grupo, jugador con cuenta o quien anota un equipo desde su celular: los únicos que anotan en la
 * ronda (`upsert_ronda_libre_scores` / `upsert_ronda_equipos_scores`). Una cuenta cualquiera con el código, no.
 */
export function isRoundParticipant(access: RoundPushAccess, userId: string): boolean {
  const p = access.participants
  return p.creadorId === userId || p.adminUserId === userId || p.playerUserIds.includes(userId)
    || p.teamScorerUserIds.includes(userId)
}

/** Un invitado sin cuenta prueba pertenencia con el id de su fila de jugador (misma prueba que la RPC de guardado). */
export function isRoundPlayer(access: RoundPushAccess, jugadorId: string): boolean {
  return access.participants.playerIds.includes(jugadorId)
}
