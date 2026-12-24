// src/lib/data/tournaments/llave-en-vivo.ts
//
// La llave de match play en el en vivo (`TorneoEnVivo.llave`, PR 5a de las llaves; plan
// docs/superpowers/plans/2026-12-19-llaves-match-play.md §5). Solo para torneos con `bracket_mode='single_elimination'`
// (`juegaConLlave`). Cada cruce por ronda con sus jugadores, su siembra, el ganador, la decisión, el resultado, el grupo
// y el estado. Las vistas de la llave leen ESTO, no `rounds`, para «sin empezar» o «faltan por terminar» (decisión del
// 4b: quien pasa con bye tiene una tarjeta individual vacía que no es un match pendiente).
//
//  - Decididos (bye, jugado, walkover, retiro, desempate, comite): ganador, decisión y el texto guardado al decidir
//    (`resultado`, «4&3» en un 'jugado'; null en el resto). No se lee su tarjeta ni se recalcula.
//  - Por jugarse con su tarjeta: el match con `leerMatchDelGrupo` (la cadena de la copa), en el orden de la tarjeta.
//  - La estructura (nombres de ronda, campeón) sale de `src/golf/torneo/llave.ts`: `llaveDesdeFilas` valida el cuadro
//    (lanza si la base está inconsistente: una llave rota no se muestra), `nombreDeLaRonda`, `campeonDeLaLlave`.
//
// `tournament_bracket_matches` solo la lee `authenticated` (migración 20261222120000): el en vivo público usa el
// cliente anónimo, así que los cruces llegan por `leerCruces` (inyectado; en el servidor, `crucesDeLaLlaveDelTorneo`
// con el cliente de servicio, acotado al torneo que el visor ya pudo leer).
//
// Este módulo es PURO (tipos y `llaveEnVivoDesdeLosCruces`: también lo usa el ejemplo de crear torneo, en el
// navegador). La lectura vive en `llave-en-vivo-lectura.ts`.

import {
  campeonDeLaLlave, DECISIONES_DEL_CRUCE, ganadorDelMatchJugado, llaveDesdeFilas, nombreDeLaRonda, type DecisionDelCruce,
  type ResultadoDelMatchJugado,
} from '@/golf/torneo/llave'
import { marcadorDelMatch, type EstadoMatchDeCopa } from '@/golf/formats/copa-match-play'
import type { CruceGuardado } from './llave'
import type { MatchDelGrupo } from './match-del-grupo'
import { hoyosDelMatchEnVivo, jugadoresEnOrdenDeLaTarjeta, type HoyoDelMatchEnVivo } from './match-en-vivo'

/** Lee los cruces de la llave de un torneo (`leerCrucesDeLaLlave` con un cliente que pueda leer la tabla). */
export type LeerCrucesDeLaLlave = (torneoId: string) => Promise<CruceGuardado[]>

export interface JugadorDeLaLlaveEnVivo {
  /** `players.id` del inscrito. */
  id: string
  nombre: string
  /** 1 = el mejor sembrado. */
  siembra: number
}

/**
 * Estado de un cruce. 'bye' y 'decidido' (jugado o por el comité) ya tienen ganador; 'por_definir' espera a quien
 * gane el cruce anterior; con los dos lados y sin ganador, el estado del match (`EstadoMatchDeCopa`): 'sin_empezar'
 * (también sin tarjeta todavía), 'en_juego', 'por_cerrar', 'cerrado' (tarjeta cerrada con ganador: espera que la llave
 * avance) o 'sin_terminar' (tarjeta cerrada con el match abierto o en AS: decide el comité).
 */
export type EstadoDelCruceEnVivo = 'bye' | 'decidido' | 'por_definir' | EstadoMatchDeCopa

/** El match de un cruce por jugarse, leído de su tarjeta. `a`/`b` = ids en el ORDEN DE LA TARJETA (no del cruce). */
export interface MatchDelCruceEnVivo {
  a: string
  b: string
  /** «2 UP», «AS», «3&2»… del motor; vacío sin empezar. */
  marcador: string
  /** Quién va arriba o ganó en la tarjeta (orden de la tarjeta); null = AS o sin empezar. */
  lider: 'a' | 'b' | null
  jugados: number
  hoyos: HoyoDelMatchEnVivo[]
  /**
   * Lo que da la tarjeta para la llave (`ganadorDelMatchJugado`, ids de `players`): 'empate' = AS al último hoyo con la
   * tarjeta cerrada (el único desempate del comité, D1); 'sin_terminar' = cerrada con el match abierto; 'ganado' = el
   * ganador que la llave avanza (o que el comité confirma si no avanzó sola); null con la tarjeta abierta.
   */
  alCerrar: ResultadoDelMatchJugado
}

export interface CruceEnVivo {
  ronda: number
  posicion: number
  a: JugadorDeLaLlaveEnVivo | null
  b: JugadorDeLaLlaveEnVivo | null
  /** `players.id` de quien avanza; null = sin decidir. */
  ganador: string | null
  decision: DecisionDelCruce | null
  /** Texto guardado al decidir («4&3» en un 'jugado'); null sin decidir, en un bye y en las decisiones del comité. */
  resultado: string | null
  /** Grupo (la tarjeta) que juega el cruce; null = sin grupo todavía (o bye). */
  groupId: string | null
  estado: EstadoDelCruceEnVivo
  /** Solo por jugarse, con tarjeta y neto visible para quien mira. */
  match: MatchDelCruceEnVivo | null
}

export interface RondaDeLaLlaveEnVivo {
  ronda: number
  /** «Final», «Semifinal», «Cuartos», «Octavos» o «Ronda N» (`nombreDeLaRonda`). */
  nombre: string
  cruces: CruceEnVivo[]
}

export interface LlaveEnVivo {
  /** Lugares del cuadro (potencia de 2). */
  tamano: number
  rondas: RondaDeLaLlaveEnVivo[]
  /** `players.id` del campeón (`campeonDeLaLlave`); null mientras no se decide la final. */
  campeon: string | null
}

function decisionGuardada(decision: string | null): DecisionDelCruce | null {
  return (DECISIONES_DEL_CRUCE as readonly string[]).includes(decision ?? '') ? (decision as DecisionDelCruce) : null
}

/** El estado de un cruce sin abrir su tarjeta (null = por jugarse con tarjeta: lo dice el match). */
export function estadoSinTarjeta(c: Pick<CruceGuardado, 'a' | 'b' | 'ganador' | 'decision'>): EstadoDelCruceEnVivo | null {
  if (c.decision === 'bye') return 'bye'
  if (c.ganador != null) return 'decidido'
  if (c.a == null || c.b == null) return 'por_definir'
  return null
}

/**
 * La llave del en vivo desde sus cruces guardados. Puro. `nombres`: `players.id` → nombre. `matches`: el match de
 * cada grupo por jugarse que se pudo leer (por `groupId`). `conDetalle`: quien mira ve el neto (`!vista.sinNeto`,
 * la misma regla que la copa); sin él no viaja ni el match ni el texto del resultado, solo quién avanzó.
 * Lanza si los cruces no forman un cuadro válido (`llaveDesdeFilas`) o si la tarjeta de un cruce es de otros jugadores.
 */
export function llaveEnVivoDesdeLosCruces(args: {
  cruces: readonly CruceGuardado[]
  nombres: ReadonlyMap<string, string>
  matches: ReadonlyMap<string, MatchDelGrupo>
  conDetalle: boolean
}): LlaveEnVivo {
  const { cruces, nombres, matches, conDetalle } = args
  const llave = llaveDesdeFilas(cruces)
  const jugador = (id: string | null, siembra: number | null): JugadorDeLaLlaveEnVivo | null =>
    id == null ? null : { id, nombre: nombres.get(id) ?? 'Jugador', siembra: siembra ?? 0 }

  const enVivo: CruceEnVivo[] = cruces.map((c) => {
    const base = {
      ronda: c.ronda,
      posicion: c.posicion,
      a: jugador(c.a, c.siembraA),
      b: jugador(c.b, c.siembraB),
      ganador: c.ganador,
      decision: decisionGuardada(c.decision),
      resultado: conDetalle ? c.resultado : null,
      groupId: c.groupId,
    }
    const sinTarjeta = estadoSinTarjeta(c)
    if (sinTarjeta) return { ...base, estado: sinTarjeta, match: null }
    const m = c.groupId ? matches.get(c.groupId) : undefined
    // Sin tarjeta, o con la tarjeta todavía armándose (sin el par enlazado): el motor no tiene un match que leer.
    if (!m || !m.esMatch || m.sinEnlace.length > 0) return { ...base, estado: 'sin_empezar', match: null }
    const orden = jugadoresEnOrdenDeLaTarjeta(m, c)
    const match: MatchDelCruceEnVivo | null = conDetalle
      ? {
          ...orden, ...marcadorDelMatch(m.resultado), jugados: m.resultado?.holesPlayed ?? 0, hoyos: hoyosDelMatchEnVivo(m.resultado?.holes ?? []),
          alCerrar: ganadorDelMatchJugado(m.resultado, m.tarjetaCerrada, orden),
        }
      : null
    // En una llave no hay empate: el AS con la tarjeta cerrada no es un match «cerrado» (en la copa, medio punto a cada
    // lado) sino uno sin terminar que decide el comité (desempate).
    // OJO (5b): el AS al último hoyo con la tarjeta ABIERTA sale 'por_cerrar' con `lider: null` y marcador «AS». No es
    // «ganó, falta cerrar»: la vista lo pinta como empatado a la espera del desempate (solo con `lider` hay ganador).
    const estado = m.estado === 'cerrado' && m.resultado?.winner == null ? 'sin_terminar' : m.estado
    return { ...base, estado, match }
  })

  const rondas: RondaDeLaLlaveEnVivo[] = Array.from({ length: llave.rondas }, (_, i) => ({
    ronda: i + 1,
    nombre: nombreDeLaRonda(i + 1, llave.rondas),
    cruces: enVivo.filter((c) => c.ronda === i + 1).sort((x, y) => x.posicion - y.posicion),
  }))
  return { tamano: llave.tamano, rondas, campeon: campeonDeLaLlave(llave) }
}
