// src/lib/data/tournaments/match-del-grupo.ts
//
// FUENTE ÚNICA: el match de un grupo de match play de un torneo (un grupo = una tarjeta de ronda libre de 2). La usan
// la copa (`copa.ts`), la reconciliación de la llave (`llave-reconciliar.ts`) y la llave del en vivo
// (`llave-en-vivo.ts`). Dice:
//  - los dos jugadores EN EL ORDEN DE LA TARJETA (`a` = primera fila del `MatchResult`), con su inscrito
//    (`tournament_group_players.jugador_ronda_id`) si la fila está enlazada;
//  - el resultado con la cadena de la copa: `cargarRondaLibreEnVivo` → `buildMatchResult` (`calcularMatchPlay` con la
//    tabla de SI del match y el course handicap que puntúa);
//  - si la tarjeta está cerrada (`esRondaCerrada`);
//  - si el grupo es un cruce de la llave decidido por el comité (walkover, retiro o desempate), esa adjudicación, que
//    MANDA sobre los golpes (como `adjudicado` en `copa-match-play.ts`): el match queda 'cerrado' con ese ganador.
//
// No calcula golf: lee el motor y lo ordena. Un error al leer la tarjeta LANZA (nunca un match inventado).

import type { SupabaseClient } from '@supabase/supabase-js'
import type { MatchResult } from '@/golf/formats/match-play'
import { estadoDelMatch, type EstadoMatchDeCopa } from '@/golf/formats/copa-match-play'
import { DECISIONES_DEL_COMITE, type DecisionDelComite } from '@/golf/torneo/llave'
import { parDelMatch } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { buildMatchResult } from '@/lib/ronda/match'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import type { LeerIndicesDePerfil } from '@/lib/data/indices-de-perfil-lectura'
import type { LoadRondaResult } from '@/app/ronda-libre/[codigo]/types'

/** La tarjeta del grupo ya leída (`cargarRondaLibreEnVivo` con status 'ok'). */
export type TarjetaLeida = Extract<LoadRondaResult, { status: 'ok' }>

/** Lo que mira el match de su cruce de la llave (columnas de `tournament_bracket_matches`). */
export interface CruceDelMatch {
  ganador: string | null
  decision: string | null
}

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
  /** Lado que ganó por decisión del comité (orden de la tarjeta); null = lo dicen los golpes. */
  adjudicado: 'a' | 'b' | null
  /** La decisión del comité detrás de `adjudicado`. */
  decision: DecisionDelComite | null
  /** Estado del match: 'cerrado' si el comité lo adjudicó; si no, el del motor (`estadoDelMatch`). */
  estado: EstadoMatchDeCopa
}

function esDecisionDelComite(decision: string | null | undefined): decision is DecisionDelComite {
  return (DECISIONES_DEL_COMITE as readonly string[]).includes(decision ?? '')
}

/**
 * El match del grupo desde su tarjeta ya leída. Puro. `playerDeFila`: jugador_ronda_id → player_id (el enlace del
 * inicio). `cruce`: el cruce de la llave que juega este grupo, si lo es. Lanza si el comité adjudicó el cruce a
 * alguien que no está en la tarjeta: la llave y la tarjeta no calzan, y eso no se muestra ni se avanza en silencio.
 */
export function matchDelGrupoDesdeLaTarjeta(
  tarjeta: Pick<TarjetaLeida, 'ronda' | 'parMap' | 'siMap' | 'courseHcpMap'>,
  playerDeFila: ReadonlyMap<string, string>,
  cruce?: CruceDelMatch | null,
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

  let adjudicado: MatchDelGrupo['adjudicado'] = null
  let decision: DecisionDelComite | null = null
  if (cruce?.ganador != null && esDecisionDelComite(cruce.decision)) {
    adjudicado = par && cruce.ganador === a?.playerId ? 'a' : par && cruce.ganador === b?.playerId ? 'b' : null
    if (adjudicado == null) throw new Error('el ganador que fijó el comité no está en la tarjeta del cruce')
    decision = cruce.decision
  }

  return {
    filas: filas.length,
    esMatch: par != null,
    sinEnlace: filas.map((f) => jugador(f)!).filter((j) => j.playerId == null),
    a,
    b,
    resultado,
    tarjetaCerrada,
    adjudicado,
    decision,
    estado: adjudicado != null ? 'cerrado' : estadoDelMatch(resultado, tarjetaCerrada).estado,
  }
}

/**
 * Los jugadores del match EN EL ORDEN DE LA TARJETA (`a` = primera fila del `MatchResult`, que no tiene por qué ser
 * el lado A del cruce). Lanza si la tarjeta no es un par enlazado a los dos jugadores del cruce: una llave no avanza
 * con una tarjeta que no calza.
 */
export function jugadoresEnOrdenDeLaTarjeta(
  match: Pick<MatchDelGrupo, 'esMatch' | 'a' | 'b'>,
  cruce: { a: string | null; b: string | null },
): { a: string; b: string } {
  const a = match.esMatch ? match.a?.playerId : undefined
  const b = match.esMatch ? match.b?.playerId : undefined
  if (!a || !b || a === b || ![a, b].includes(cruce.a ?? '') || ![a, b].includes(cruce.b ?? '')) {
    throw new Error('la tarjeta del cruce no calza con sus dos jugadores')
  }
  return { a, b }
}

/**
 * Lee la tarjeta del grupo (`codigo`) y arma su match (`matchDelGrupoDesdeLaTarjeta`). LANZA si la tarjeta no se pudo
 * leer: un marcador o una llave con un match de menos sería un resultado incorrecto.
 */
export async function leerMatchDelGrupo(
  supabase: SupabaseClient,
  grupo: { codigo: string; playerDeFila: ReadonlyMap<string, string> },
  leerIndices: LeerIndicesDePerfil | null,
  cruce?: CruceDelMatch | null,
): Promise<MatchDelGrupo> {
  const res = await cargarRondaLibreEnVivo(supabase, grupo.codigo, leerIndices)
  if (res.status !== 'ok') throw new Error(`la tarjeta ${grupo.codigo} respondió ${res.status}`)
  return matchDelGrupoDesdeLaTarjeta(res, grupo.playerDeFila, cruce)
}
