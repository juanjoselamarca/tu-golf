// src/lib/data/tournaments/copa.ts
//
// Copa estilo Ryder de un torneo de match play por grupos (LB Open: Junior vs Senior, LB-4/LB-9).
// Cada grupo del torneo es UN match: una tarjeta de ronda libre de exactamente 2 jugadores
// (`motivoGruposDeMatchPlay`). Cada match se calcula con la MISMA cadena que la vista en vivo de
// su ronda (`cargarRondaLibreEnVivo` → `buildMatchResult` → `matchDeLaRonda`): hoyos con la tabla
// de SI del match (A2, `fetchHoyosDeLaRondaLibre`) y el course handicap que puntúa
// (`courseHandicapsDeRonda`). El marcador lo suma el motor puro `calcularCopaMatchPlay`.
//
// Lados de la copa: las DOS categorías del torneo (`players.category_id`), ordenadas por nombre
// (Junior = A, Senior = B). Con otra cantidad de categorías, o un match cuyos jugadores no son
// uno de cada lado, se muestran los matches sin marcador de copa (`marcador: null`).
//
// Oficial = match terminado con la tarjeta cerrada (`rondas_libres.estado = 'finalizada'`);
// terminado con la tarjeta abierta = "por cerrar" (virtual). Sin adjudicación de WD: el anotador
// concede los hoyos que faltan y el match se cierra solo (decisión LB-9).

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  calcularCopaMatchPlay, marcadorDelMatch, puntosDeMatchDeCopa, VALOR_DE_MATCH_POR_DEFECTO,
  type EstadoMatchDeCopa, type LadoDeCopa, type MarcadorDeCopa, type MatchDeCopa,
} from '@/golf/formats/copa-match-play'
import type { HoleResult, MatchHoleDetail } from '@/golf/formats/match-play'
import { parDelMatch } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'
import { buildMatchResult } from '@/lib/ronda/match'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import type { LeerIndicesDePerfil } from '@/lib/data/indices-de-perfil-lectura'
import { leerValoresDeLaCopa } from '@/lib/data/tournaments/valor-en-copa'
import { esCapitanDeSuEquipo, leerCapitanesDeLaCopa } from '@/lib/data/tournaments/capitanes-de-copa'
import { compararComoElPanel } from '@/lib/data/tournaments/orden-de-grupos'
import { conJugadores, jugadoresSinGrupo, matchCompleto, soloAprobados } from '@/lib/data/tournaments/integrantes-de-los-grupos'
import { EQUIPOS_DE_UNA_COPA } from '@/golf/torneo/copa-por-equipos'
import { RONDA_FINALIZADA } from '@/golf/ronda-libre/estado-ronda'
import { inscritoAprobado } from '@/golf/tournament-status'
import { captureError } from '@/lib/error-tracking'
import { torneoPorJugarOEnJuego } from '@/golf/tournament-live-status'

/** Estado de la tarjeta que cierra el match (la ronda libre se finalizó). */
export const ESTADO_TARJETA_CERRADA = RONDA_FINALIZADA

export interface LadoDeLaCopa { id: string; nombre: string }

export interface HoyoDelMatchEnVivo {
  numero: number
  par: number
  /** Golpes brutos; null = sin anotar o concedido (lo dice `resultado`). */
  golpesA: number | null
  golpesB: number | null
  /** Golpes de ventaja que recibe cada uno en el hoyo (los del motor, LB-2). */
  recibeA: number
  recibeB: number
  resultado: HoleResult
  /** Estado del match tras el hoyo: + = A arriba, − = B arriba. */
  estado: number
  /** El match ya estaba decidido antes de este hoyo (no se jugó). */
  trasElCierre: boolean
}

/** Los hoyos del motor (`calcularMatchPlay`) en la forma del en vivo: los golpes recibidos van tal cual (pueden ser 2). */
export function hoyosDelMatchEnVivo(holes: readonly MatchHoleDetail[]): HoyoDelMatchEnVivo[] {
  return holes.map((h) => ({
    numero: h.numero,
    par: h.par,
    golpesA: h.grossA,
    golpesB: h.grossB,
    recibeA: h.strokesA,
    recibeB: h.strokesB,
    resultado: h.result,
    estado: h.matchState,
    trasElCierre: h.afterMatchEnd,
  }))
}

export interface JugadorDelMatch {
  nombre: string
  lado: LadoDeCopa | null
  /** Es el capitán de su equipo (`categories.capitan_player_id`, uno por equipo). Ausente = no. */
  capitan?: boolean
}

export interface MatchEnVivo {
  /** Id del grupo del torneo. */
  id: string
  grupo: string
  a: JugadorDelMatch
  b: JugadorDelMatch
  estado: EstadoMatchDeCopa
  /** "3&2", "1 UP", "AS"… (terminado) o "2 UP", "AS" (en juego). Vacío sin empezar. */
  marcador: string
  /** Quién va arriba o ganó; null = AS o sin empezar. */
  lider: 'a' | 'b' | null
  jugados: number
  hoyos: HoyoDelMatchEnVivo[]
  /** Puntos que vale el match en la copa: 1, 2 o 3 (`tournament_groups.valor_en_copa`). */
  valor: number
  /** Hora de salida del match (`tournament_groups.tee_time`, ISO); null si el organizador no la cargó. */
  salida?: string | null
}

/**
 * Por qué la copa no tiene marcador. Se le muestra al organizador (`audiencia` organizer) para que lo
 * corrija antes de que el espectador vea una copa sin puntos; /pre-torneo lo revisa.
 */
export type MotivoSinMarcador =
  | { motivo: 'sin_dos_categorias'; categorias: number }
  /** El grupo no tiene tarjeta de ronda libre: su match no se puede leer (la copa saldría con un match de menos). */
  | { motivo: 'match_sin_tarjeta'; grupo: string }
  /** La tarjeta del grupo no tiene exactamente 2 jugadores: no es un match. */
  | { motivo: 'match_incompleto'; grupo: string; jugadores: number }
  /** Un jugador de la tarjeta sin enlace a su inscripción (`tournament_group_players.jugador_ronda_id`): sin categoría que leer. */
  | { motivo: 'jugador_sin_enlace'; grupo: string; jugador: string }
  | { motivo: 'jugador_sin_lado'; grupo: string; jugador: string }
  | { motivo: 'mismo_lado'; grupo: string; lado: string }

export interface CopaEnVivo {
  lados: Record<LadoDeCopa, LadoDeLaCopa> | null
  marcador: MarcadorDeCopa | null
  /** Vacío si hay marcador. */
  sinMarcador: MotivoSinMarcador[]
  matches: MatchEnVivo[]
}

/** Cómo quedó armado un match, para sus motivos: los que no se pueden leer no se miran por lado. */
export interface ArmadoDelMatch extends Pick<MatchEnVivo, 'grupo' | 'a' | 'b'> {
  /** Filas de la tarjeta del grupo (un match = 2). */
  jugadoresEnTarjeta: number
  /** Nombres de las filas de la tarjeta sin enlace a su inscripción. */
  sinEnlace: readonly string[]
}

/**
 * Los motivos de un torneo sin marcador de copa, en el orden de sus grupos. Primero lo que impide leer el match
 * (incompleto, sin enlace), aunque falten las categorías; después, con lados, a quién le falta o sobra un lado.
 * Un jugador se reporta una sola vez, por el motivo más de fondo. `gruposSinTarjeta`: los grupos sin tarjeta de
 * ronda libre en un torneo que ya armó las suyas (antes se descartaban sin aviso).
 */
export function motivosSinMarcador(
  lados: Record<LadoDeCopa, LadoDeLaCopa> | null,
  categorias: number,
  matches: ReadonlyArray<ArmadoDelMatch>,
  gruposSinTarjeta: ReadonlyArray<string> = [],
): MotivoSinMarcador[] {
  const motivos: MotivoSinMarcador[] = lados ? [] : [{ motivo: 'sin_dos_categorias', categorias }]
  for (const grupo of gruposSinTarjeta) motivos.push({ motivo: 'match_sin_tarjeta', grupo })
  for (const m of matches) {
    if (m.jugadoresEnTarjeta !== 2) { motivos.push({ motivo: 'match_incompleto', grupo: m.grupo, jugadores: m.jugadoresEnTarjeta }); continue }
    const sinEnlace = new Set(m.sinEnlace)
    for (const jugador of sinEnlace) motivos.push({ motivo: 'jugador_sin_enlace', grupo: m.grupo, jugador })
    if (!lados || sinEnlace.size > 0) continue
    const sinLado = [m.a, m.b].filter((j) => !j.lado)
    for (const j of sinLado) motivos.push({ motivo: 'jugador_sin_lado', grupo: m.grupo, jugador: j.nombre })
    if (sinLado.length === 0 && m.a.lado === m.b.lado) motivos.push({ motivo: 'mismo_lado', grupo: m.grupo, lado: lados[m.a.lado as LadoDeCopa].nombre })
  }
  return motivos
}

/** Nombre de una fila que falta en un match incompleto. */
const SIN_RIVAL = '—'

interface GrupoDelTorneo {
  id: string
  name: string
  /** Orden del panel (Match 1, 2, …): la copa lista los matches en ese orden, no en el que devuelve la base. */
  sort_order?: number | null
  /** Hora de salida (ISO). Opcional: un lector que no la pide deja el match sin hora, nunca falla. */
  tee_time?: string | null
  ronda_libre_id: string | null
  tournament_group_players: Array<{ player_id: string; jugador_ronda_id?: string | null }> | null
}

/** Los grupos en el orden del panel (`compararComoElPanel`), para que el en vivo y el panel coincidan. */
function ordenDelPanel<G extends GrupoDelTorneo>(grupos: readonly G[]): G[] {
  return [...grupos].sort(compararComoElPanel)
}

/** Las dos categorías como lados (por nombre: Junior antes que Senior). null si no son exactamente dos. */
export function ladosDeLaCopa(categorias: ReadonlyArray<{ id: string; name: string }>): Record<LadoDeCopa, LadoDeLaCopa> | null {
  if (categorias.length !== EQUIPOS_DE_UNA_COPA) return null
  const [a, b] = [...categorias].sort((x, y) => x.name.localeCompare(y.name, 'es'))
  return { A: { id: a.id, nombre: a.name }, B: { id: b.id, nombre: b.name } }
}

/** FUENTE ÚNICA: el lado de la copa de una categoría (la de un inscrito); null si no es de ninguno (o no hay copa). */
export function ladoDeLaCategoria(
  categoryId: string | null | undefined,
  lados: Record<LadoDeCopa, LadoDeLaCopa> | null,
): LadoDeCopa | null {
  if (!lados || !categoryId) return null
  return categoryId === lados.A.id ? 'A' : categoryId === lados.B.id ? 'B' : null
}

/**
 * FUENTE ÚNICA: los lados de la copa que un match ya tiene ocupados. Cuenta solo a los inscritos aprobados, como el
 * cupo y el inicio (`motivoEquiposDeLaCopa`): un pendiente en el match no juega, así que no le quita el lugar a su equipo.
 * La usan el «Agregar jugador» de la tarjeta (`candidatosPorEquipo`) y el select «Grupo» de la fila del inscrito.
 */
export function ladosOcupadosDelMatch(
  grupo: { players: ReadonlyArray<{ player_id: string }> },
  inscritos: ReadonlyArray<{ id: string; status: string | null; category_id?: string | null }>,
  lados: Record<LadoDeCopa, LadoDeLaCopa>,
): Set<LadoDeCopa> {
  const porId = new Map(inscritos.map((p) => [p.id, p]))
  const ocupados = new Set<LadoDeCopa>()
  for (const gp of grupo.players) {
    const p = porId.get(gp.player_id)
    if (!p || !inscritoAprobado(p.status)) continue
    const lado = ladoDeLaCategoria(p.category_id, lados)
    if (lado) ocupados.add(lado)
  }
  return ocupados
}

/** «6 Junior · 6 Senior»: cuántos inscritos tiene cada lado, en el orden de los lados. */
export function conteoPorLado(
  inscritos: ReadonlyArray<{ category_id?: string | null }>,
  lados: Record<LadoDeCopa, LadoDeLaCopa>,
): Array<{ lado: LadoDeCopa; nombre: string; n: number }> {
  return (['A', 'B'] as const).map((lado) => ({
    lado,
    nombre: lados[lado].nombre,
    n: inscritos.filter((p) => ladoDeLaCategoria(p.category_id, lados) === lado).length,
  }))
}

/** Movido al motor de la copa (fuente única, la usa también el anotador de la copa). */
export { marcadorDelMatch }

/**
 * Arma la copa de un torneo de match play. Un error al leer cualquier match LANZA: un marcador
 * con un match de menos sería un resultado incorrecto (la ruta pública responde 503 sin CDN y el
 * navegador conserva lo último bueno).
 */
export async function armarCopaDelTorneo(
  supabase: SupabaseClient,
  torneo: {
    id: string; categories: ReadonlyArray<{ id: string; name: string }> | null; tournament_groups: readonly GrupoDelTorneo[] | null
    /** Status del torneo: la hora de salida viaja solo mientras se juega (`torneoPorJugarOEnJuego`); sin él, sin hora. */
    status?: string | null
  },
  leerIndices: LeerIndicesDePerfil | null,
): Promise<CopaEnVivo> {
  const grupos = ordenDelPanel((torneo.tournament_groups ?? []).filter((g) => g.ronda_libre_id))
  const rondaIds = grupos.map((g) => g.ronda_libre_id as string)
  if (rondaIds.length === 0) return armarCopaPorIniciar(supabase, torneo)

  const [{ data: rondas, error: rErr }, { data: inscritos, error: pErr }, valores, capitanes] = await Promise.all([
    supabase.from('rondas_libres').select('id, codigo').in('id', rondaIds),
    supabase.from('players').select('id, category_id, status').eq('tournament_id', torneo.id),
    // Aparte de los SELECT de los consumidores: sin la migración del valor, todo vale 1 (el en vivo no se rompe).
    leerValoresDeLaCopa(supabase, torneo.id),
    // El capitán de cada equipo (uno por equipo); sin la migración, sin C.
    leerCapitanesDeLaCopa(supabase, torneo.id),
  ])
  if (rErr) throw rErr
  if (pErr) throw pErr
  const codigoDe = new Map(((rondas ?? []) as Array<{ id: string; codigo: string }>).map((r) => [r.id, r.codigo]))
  const categoriaDe = new Map(((inscritos ?? []) as Array<{ id: string; category_id: string | null }>).map((p) => [p.id, p.category_id]))
  const aprobadosDelTorneo = ((inscritos ?? []) as Array<{ id: string; status?: string | null }>).filter((p) => inscritoAprobado(p.status))
  const lados = ladosDeLaCopa(torneo.categories ?? [])
  const conHora = torneoPorJugarOEnJuego(torneo.status)
  const ladoDeCategoria = (cat: string | null | undefined): LadoDeCopa | null =>
    !lados || !cat ? null : cat === lados.A.id ? 'A' : cat === lados.B.id ? 'B' : null

  const cargados = await Promise.all(grupos.map(async (g) => {
    // El código abre la tarjeta: se usa para leerla y NO viaja en la copa (la ve también el visor sin sesión).
    const codigo = codigoDe.get(g.ronda_libre_id as string) ?? null
    if (!codigo) throw new Error(`copa: la tarjeta del grupo ${g.id} no tiene código`)
    const res = await cargarRondaLibreEnVivo(supabase, codigo, leerIndices)
    if (res.status !== 'ok') throw new Error(`copa: la tarjeta ${codigo} respondió ${res.status}`)
    return { g, res }
  }))

  const deCopa: MatchDeCopa[] = []
  const armados: ArmadoDelMatch[] = []
  const matches: MatchEnVivo[] = cargados.map(({ g, res }) => {
    const { ronda, parMap, siMap, courseHcpMap } = res
    const resultado = buildMatchResult(ronda, parMap, siMap, courseHcpMap)
    const par = parDelMatch(ronda.ronda_libre_jugadores)
    const filas = ronda.ronda_libre_jugadores
    const playerDe = new Map((g.tournament_group_players ?? []).flatMap((p) => (p.jugador_ronda_id ? [[p.jugador_ronda_id, p.player_id] as const] : [])))
    // Lado y capitán solo de un match de 2 (`par`): sin par, el nombre de la fila y sin lado, como siempre.
    const jugador = (i: 0 | 1): JugadorDelMatch => {
      const playerId = playerDe.get(par?.[i].id ?? '')
      const categoria = categoriaDe.get(playerId ?? '')
      return {
        nombre: (par?.[i] ?? filas[i])?.nombre || SIN_RIVAL,
        lado: ladoDeCategoria(categoria),
        ...(esCapitanDeSuEquipo(capitanes, playerId, categoria) ? { capitan: true } : {}),
      }
    }
    const a = jugador(0)
    const b = jugador(1)
    armados.push({
      grupo: g.name, a, b,
      jugadoresEnTarjeta: filas.length,
      sinEnlace: filas.filter((f) => !playerDe.has(f.id)).map((f) => f.nombre || SIN_RIVAL),
    })
    const valor = valores.get(g.id)?.valor ?? VALOR_DE_MATCH_POR_DEFECTO
    const match: MatchDeCopa = {
      id: g.id,
      valor,
      ladoDeA: a.lado ?? 'A',
      resultado,
      tarjetaCerrada: ronda.estado === ESTADO_TARJETA_CERRADA,
    }
    if (a.lado && b.lado && a.lado !== b.lado) deCopa.push(match)
    return {
      id: g.id,
      grupo: g.name,
      a,
      b,
      estado: puntosDeMatchDeCopa(match).estado,
      ...marcadorDelMatch(resultado),
      jugados: resultado?.holesPlayed ?? 0,
      valor,
      salida: conHora ? g.tee_time ?? null : null,
      hoyos: hoyosDelMatchEnVivo(resultado?.holes ?? []),
    }
  })

  // Marcador solo si TODOS los matches son uno de cada lado: con uno mal armado la copa mentiría.
  // Un grupo vacío o con solo pendientes no recibe tarjeta al iniciar (`conJugadores`, como la hoja de inicio): no cuenta
  // como match sin tarjeta, o la copa que antes de iniciar mostraba 0 a 0 quedaría sin marcador toda la ronda.
  const gruposSinTarjeta = conJugadores(soloAprobados((torneo.tournament_groups ?? []).filter((g) => !g.ronda_libre_id)
    .map((g) => ({ name: g.name, players: g.tournament_group_players ?? [] })), aprobadosDelTorneo)).map((g) => g.name)
  const sinMarcador = motivosSinMarcador(lados, torneo.categories?.length ?? 0, armados, gruposSinTarjeta)
  const marcador = sinMarcador.length === 0 && deCopa.length === matches.length ? calcularCopaMatchPlay(deCopa) : null
  return { lados, marcador, sinMarcador, matches }
}

/**
 * La copa por iniciar (`copaPorIniciar`: ningún grupo tiene tarjeta todavía): los lados y, si cada match ya tiene a los dos equipos,
 * el marcador 0 a 0 con los puntos en juego del motor (`calcularCopaMatchPlay` con todos los matches sin empezar: el
 * valor de cada uno, Capitanes ×2 incluido). Si un aprobado no está en un match, o un grupo no tiene a los dos lados
 * (contando solo aprobados), sin marcador: no se
 * afirma una copa que todavía no está armada. Leer los inscritos o los valores puede fallar: ahí la copa queda sin
 * marcador (lo de antes), nunca un error en la portada de un torneo que no ha empezado.
 */
async function armarCopaPorIniciar(
  supabase: SupabaseClient,
  torneo: { id: string; categories: ReadonlyArray<{ id: string; name: string }> | null; tournament_groups: readonly GrupoDelTorneo[] | null },
): Promise<CopaEnVivo> {
  const lados = ladosDeLaCopa(torneo.categories ?? [])
  const sinMarcador = motivosSinMarcador(lados, torneo.categories?.length ?? 0, [])
  const sinCopa: CopaEnVivo = { lados, marcador: null, sinMarcador, matches: [] }
  const grupos = ordenDelPanel(torneo.tournament_groups ?? [])
  if (!lados || grupos.length === 0) return sinCopa
  try {
    const [{ data: inscritos, error }, valores] = await Promise.all([
      supabase.from('players').select('id, category_id, status').eq('tournament_id', torneo.id),
      leerValoresDeLaCopa(supabase, torneo.id),
    ])
    if (error) throw error
    // Solo los aprobados (como «Iniciar torneo»): un pendiente en un grupo no arma su match.
    const aprobados = ((inscritos ?? []) as Array<{ id: string; category_id: string | null; status: string | null }>).filter((p) => inscritoAprobado(p.status))
    const enMatches = soloAprobados(grupos.map((g) => ({ id: g.id, name: g.name, ronda_libre_id: g.ronda_libre_id ?? null, players: g.tournament_group_players ?? [] })), aprobados)
    // Con un aprobado sin match la copa está a medio armar: no se afirma cuántos puntos hay en juego.
    if (jugadoresSinGrupo(aprobados, enMatches).length > 0) return sinCopa
    const categoriaDe = new Map(aprobados.map((p) => [p.id, p.category_id]))
    const ladoDe = (playerId: string): LadoDeCopa | null => {
      const cat = categoriaDe.get(playerId)
      return cat === lados.A.id ? 'A' : cat === lados.B.id ? 'B' : null
    }
    const deCopa: MatchDeCopa[] = []
    // Un grupo vacío (o con solo pendientes) no recibe tarjeta al iniciar: no cuenta, igual que en el panel y en la hoja.
    for (const g of conJugadores(enMatches)) {
      // Un grupo de 3 o 4 no es un match: la copa está a medio armar.
      if (!matchCompleto(g)) return sinCopa
      const ladosDelGrupo = g.players.map((p) => ladoDe(p.player_id))
      if (ladosDelGrupo.some((l) => l === null)) return sinCopa
      if (!ladosDelGrupo.includes('A') || !ladosDelGrupo.includes('B')) return sinCopa
      deCopa.push({ id: g.id, valor: valores.get(g.id)?.valor ?? VALOR_DE_MATCH_POR_DEFECTO, ladoDeA: 'A', resultado: null })
    }
    if (deCopa.length === 0) return sinCopa
    return { lados, marcador: calcularCopaMatchPlay(deCopa), sinMarcador, matches: [] }
  } catch (e) {
    void captureError(e, { context: 'copa.por_iniciar', level: 'warning', meta: { torneoId: torneo.id } })
    return sinCopa
  }
}

/**
 * La copa de un torneo para la ficha (`/torneo/[slug]`), que ya leyó sus grupos (`fetchTournamentGroups`) y no trae
 * las categorías. Misma cadena que el en vivo (`armarCopaDelTorneo`); un error LANZA.
 */
export async function leerCopaDelTorneo(
  supabase: SupabaseClient,
  torneoId: string,
  grupos: readonly GrupoDelTorneo[],
  leerIndices: LeerIndicesDePerfil | null,
): Promise<CopaEnVivo> {
  const { data, error } = await supabase.from('categories').select('id, name').eq('tournament_id', torneoId)
  if (error) throw error
  return armarCopaDelTorneo(supabase, { id: torneoId, categories: (data ?? []) as Array<{ id: string; name: string }>, tournament_groups: grupos }, leerIndices)
}
