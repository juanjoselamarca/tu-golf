// src/lib/data/tournaments/match-del-grupo.ts
//
// FUENTE ÚNICA: el match de un grupo de match play de un torneo (un grupo = una tarjeta de ronda libre de 2). La usan
// la copa (`copa.ts`), la reconciliación de la llave (`llave-reconciliar.ts`) y la llave del en vivo
// (`llave-en-vivo.ts`). Dice:
//  - los dos jugadores EN EL ORDEN DE LA TARJETA (`a` = primera fila del `MatchResult`), con su inscrito
//    (`tournament_group_players.jugador_ronda_id`) si la fila está enlazada;
//  - el resultado con la cadena de la copa: `cargarRondaLibreEnVivo` → `buildMatchResult` (`calcularMatchPlay` con la
//    tabla de SI del match y el course handicap que puntúa);
//  - si la tarjeta está cerrada (`esRondaCerrada`).
// Lo que dicen los GOLPES: un cruce de la llave ya decidido (también por el comité) no se lee de su tarjeta.
//
// No calcula golf: lee el motor y lo ordena. Un error al leer la tarjeta LANZA (nunca un match inventado).

import type { SupabaseClient } from '@supabase/supabase-js'
import type { MatchResult } from '@/golf/formats/match-play'
import { estadoDelMatch, type EstadoMatchDeCopa } from '@/golf/formats/copa-match-play'
import { parDelMatch } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { buildMatchResult } from '@/lib/ronda/match'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import type { LeerIndicesDePerfil } from '@/lib/data/indices-de-perfil-lectura'
import type { LoadRondaResult } from '@/app/ronda-libre/[codigo]/types'

/** La tarjeta del grupo ya leída (`cargarRondaLibreEnVivo` con status 'ok'). */
export type TarjetaLeida = Extract<LoadRondaResult, { status: 'ok' }>

export interface JugadorDelMatchDelGrupo {
  /** `ronda_libre_jugadores.id`. */
  filaId: string
  /** Inscrito del torneo enlazado a la fila; null = la fila no está enlazada. */
  playerId: string | null
  nombre: string
}

export interface MatchDelGrupo {
  /** Filas de la tarjeta (un match = 2). */
  filas: number
  /** La tarjeta es un match: exactamente un par (`parDelMatch`). Si no, el motor no da resultado. */
  esMatch: boolean
  /** Las filas sin enlace a su inscripción, en el orden de la tarjeta. */
  sinEnlace: JugadorDelMatchDelGrupo[]
  /**
   * Los dos lados del match en el orden de la tarjeta. Con un par, las dos filas del par; si la tarjeta no es un par,
   * sus dos primeras filas (o null si no existen) y el motor no da resultado.
   */
  a: JugadorDelMatchDelGrupo | null
  b: JugadorDelMatchDelGrupo | null
  /** `calcularMatchPlay` del match; null = sin hoyos o la tarjeta no es un match. */
  resultado: MatchResult | null
  tarjetaCerrada: boolean
  /** Estado del match según el motor (`estadoDelMatch`). */
  estado: EstadoMatchDeCopa
}

/**
 * El match del grupo desde su tarjeta ya leída. Puro. `playerDeFila`: jugador_ronda_id → player_id (el enlace del
 * inicio, `playerDeFilaDelGrupo`).
 */
export function matchDelGrupoDesdeLaTarjeta(
  tarjeta: Pick<TarjetaLeida, 'ronda' | 'parMap' | 'siMap' | 'courseHcpMap'>,
  playerDeFila: ReadonlyMap<string, string>,
): MatchDelGrupo {
  const { ronda, parMap, siMap, courseHcpMap } = tarjeta
  const filas = ronda.ronda_libre_jugadores
  const jugador = (f: { id: string; nombre?: string | null } | undefined): JugadorDelMatchDelGrupo | null =>
    f ? { filaId: f.id, playerId: playerDeFila.get(f.id) ?? null, nombre: f.nombre ?? '' } : null
  const par = parDelMatch(filas)
  const a = jugador(par?.[0] ?? filas[0])
  const b = jugador(par?.[1] ?? filas[1])
  const resultado = buildMatchResult(ronda, parMap, siMap, courseHcpMap)
  const tarjetaCerrada = esRondaCerrada(ronda.estado)

  return {
    filas: filas.length,
    esMatch: par != null,
    sinEnlace: filas.map((f) => jugador(f)!).filter((j) => j.playerId == null),
    a,
    b,
    resultado,
    tarjetaCerrada,
    estado: estadoDelMatch(resultado, tarjetaCerrada).estado,
  }
}

/**
 * Lee la tarjeta del grupo (`codigo`) y arma su match (`matchDelGrupoDesdeLaTarjeta`). LANZA si la tarjeta no se pudo
 * leer: un marcador o una llave con un match de menos sería un resultado incorrecto. Lo mismo si falla una lectura que
 * arma el neto (hoyos, ratings; o la cancha sin hoyos: `falloCerrado`): un match con golpes mal repartidos también lo
 * sería. La escala del HCP visible caída de forma permanente no lo tumba (es solo display y el match no la usa); por señal sí
 * da error y se reintenta: el HCP de una copa de 9 hoyos nunca se muestra con la escala de 18.
 */
export async function leerMatchDelGrupo(
  supabase: SupabaseClient,
  grupo: { codigo: string; playerDeFila: ReadonlyMap<string, string> },
  leerIndices: LeerIndicesDePerfil | null,
): Promise<MatchDelGrupo> {
  const res = await cargarRondaLibreEnVivo(supabase, grupo.codigo, leerIndices, { respuestaPublica: false, falloCerrado: true })
  if (res.status !== 'ok') throw new Error(`la tarjeta ${grupo.codigo} respondió ${res.status}`)
  return matchDelGrupoDesdeLaTarjeta(res, grupo.playerDeFila)
}

/** El enlace del inicio de un grupo: `jugador_ronda_id` → `player_id` (los integrantes sin fila no entran). */
export function playerDeFilaDelGrupo(grupo: {
  tournament_group_players: ReadonlyArray<{ player_id: string; jugador_ronda_id?: string | null }> | null
}): Map<string, string> {
  return new Map((grupo.tournament_group_players ?? []).flatMap((p) => (p.jugador_ronda_id ? [[p.jugador_ronda_id, p.player_id] as const] : [])))
}

export interface TarjetaDelGrupo {
  rondaId: string
  codigo: string
  estado: string | null
  /** jugador_ronda_id → player_id (el enlace del inicio). */
  playerDeFila: Map<string, string>
}

/** Lo que hace falta de un grupo para abrir su tarjeta (la fila de `tournament_groups` con sus integrantes). */
export interface GrupoConTarjeta {
  id: string
  ronda_libre_id: string | null
  tournament_group_players: ReadonlyArray<{ player_id: string; jugador_ronda_id?: string | null }> | null
}

/**
 * La tarjeta de cada grupo pedido (los grupos sin tarjeta no aparecen). Lanza si una lectura falla o si un grupo
 * enlazado a una tarjeta no la trae: nunca un match en juego pintado «sin empezar» en silencio.
 */
export async function leerTarjetasDeLosGrupos(svc: SupabaseClient, groupIds: readonly string[]): Promise<Map<string, TarjetaDelGrupo>> {
  const { data: grupos, error } = await svc
    .from('tournament_groups')
    .select('id, ronda_libre_id, tournament_group_players(player_id, jugador_ronda_id)')
    .in('id', [...groupIds])
  if (error) throw new Error(error.message)
  return tarjetasDeLosGrupos(svc, (grupos ?? []) as unknown as GrupoConTarjeta[])
}

/**
 * Como `leerTarjetasDeLosGrupos`, con los grupos ya leídos (el en vivo los trae en la fila del torneo): solo lee
 * `rondas_libres`. Lanza si la lectura falla o si un grupo enlazado no trae su tarjeta.
 */
export async function tarjetasDeLosGrupos(svc: SupabaseClient, filas: readonly GrupoConTarjeta[]): Promise<Map<string, TarjetaDelGrupo>> {
  const rondaIds = filas.map((g) => g.ronda_libre_id).filter((id): id is string => !!id)
  if (rondaIds.length === 0) return new Map()
  const { data: rondas, error: rErr } = await svc.from('rondas_libres').select('id, codigo, estado').in('id', rondaIds)
  if (rErr) throw new Error(rErr.message)
  const rondaPorId = new Map(((rondas ?? []) as Array<{ id: string; codigo: string; estado: string | null }>).map((r) => [r.id, r]))
  const tarjetas = new Map<string, TarjetaDelGrupo>()
  for (const g of filas) {
    if (!g.ronda_libre_id) continue
    const r = rondaPorId.get(g.ronda_libre_id)
    if (!r) throw new Error(`la tarjeta del grupo ${g.id} no se pudo leer`)
    tarjetas.set(g.id, { rondaId: r.id, codigo: r.codigo, estado: r.estado, playerDeFila: playerDeFilaDelGrupo(g) })
  }
  return tarjetas
}
