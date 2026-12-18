/**
 * src/golf/torneo/hcp-visible-del-torneo.ts
 *
 * En qué escala se MUESTRA (y escribe el comité) el HCP de un torneo. FUENTE ÚNICA.
 *
 * La regla general sigue siendo «HCP visible siempre a 18; el de 9 hoyos solo por dentro» (Juanjo, 12-nov): el HCP de
 * un jugador se lee como SU hándicap, y uno de 9 parece la mitad del de verdad.
 *
 * EXCEPCIÓN (Juanjo, PM, 8-dic, para el LB Open en Los Leones): «El handicap mostrado en las copas tiene que ser el
 * correspondiente a los 9 hoyos que se van a jugar … no tiene que ser dividido en 2 ni aprox, tiene que ser acorde a
 * la info de club de golf los leones.»
 *
 * Alcance (`hcpVisibleEnLosHoyosQueSeJuegan`): torneo de 9 hoyos en match play (la Ryder: copa por equipos, hoyos
 * 1-9) o en un formato por equipos (el Padre-Hijo: scramble de parejas, hoyos 10-18). Por qué ese corte:
 *  - en las dos el HCP no se lee como «el hándicap del jugador» sino como los golpes que se reciben EN ESTE nueve:
 *    en match play se comparan dos jugadores hoyo a hoyo, y en un formato por equipos el número es el de la pareja,
 *    que solo existe en esta vuelta. Mostrar 18 ahí obliga a partir de cabeza, y partir no da el número del club;
 *  - un stroke play individual de 9 hoyos sigue a 18: el HCP visible es el del jugador frente a la cancha, como en
 *    la regla general;
 *  - las rondas libres no entran: el predicado recibe un TORNEO y solo lo consultan pantallas de torneos.
 *
 * Dentro del alcance el número es el course handicap WHS de los 9 hoyos que se juegan, con el rating, el slope y el
 * par del nueve de esa vuelta del tee del jugador: el MISMO que reparte el motor (`computePlayerCourseHcp` con la
 * mitad jugada, ver `@/golf/core/hcp-visible-del-inscrito`). Nunca el de 18 partido en 2.
 */
import { isMatchPlayFormat, isTeamFormat, resolveFormatoJuego } from '@/golf/formats'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { hoyoDeSalidaEfectivo, type HoyoDeSalidaDelTorneo } from './tarjeta-del-grupo'
import { ROTULO_DEL_NUEVE } from './nueve-del-torneo'

/** Lo que el predicado necesita del torneo (las columnas de `tournaments`). */
export interface TorneoParaEscalaDelHcp {
  hole_count?: number | null
  formato_juego?: string | null
  format?: string | null
  hoyo_inicio?: number | null
}

/**
 * Escala del HCP visible: 18 (la regla general) o los 9 hoyos que se juegan, con el hoyo por el que se sale (la
 * mitad: 1 = ida, 10 = vuelta).
 */
export type EscalaDelHcpVisible = { hoyos: 18 } | { hoyos: 9; hoyoInicio: HoyoDeSalidaDelTorneo }

/** La escala de siempre: 18 hoyos. */
export const ESCALA_DE_18: EscalaDelHcpVisible = { hoyos: 18 }

/** ¿El HCP de este torneo se muestra en los 9 hoyos que se juegan? Ver el doc del módulo. */
export function hcpVisibleEnLosHoyosQueSeJuegan(torneo: TorneoParaEscalaDelHcp): boolean {
  const formato = resolveFormatoJuego(torneo)
  return torneo.hole_count === 9 && (isMatchPlayFormat(formato) || isTeamFormat(formato))
}

/** La escala del HCP visible de este torneo. El hoyo de salida es el efectivo (`hoyoDeSalidaEfectivo`), el mismo del motor. */
export function escalaDelHcpVisible(torneo: TorneoParaEscalaDelHcp): EscalaDelHcpVisible {
  if (!hcpVisibleEnLosHoyosQueSeJuegan(torneo)) return ESCALA_DE_18
  return { hoyos: 9, hoyoInicio: hoyoDeSalidaEfectivo(torneo.hoyo_inicio, 9, resolveFormatoJuego(torneo)) }
}

/**
 * Texto de la escala que acompaña al HCP donde se ve o se escribe uno en la escala de 9: «Front 9» si se juegan los
 * hoyos 1-9, «Back 9» si los 10-18 (jerga de golf, no se traduce). `null` en la escala de 18 (la de siempre, sin
 * aclaración). Sin esto alguien del comité escribe 14 pensando en 18 (revisión Fable #1024); y nombrar el nueve dice
 * que el número está calculado para esos hoyos, no el de 18 partido en dos (inbox Juanjo 09-dic).
 */
export function aclaracionDeLaEscala(escala: EscalaDelHcpVisible): string | null {
  if (escala.hoyos !== 9) return null
  return ROTULO_DEL_NUEVE[escala.hoyoInicio === 10 ? 'back' : 'front']
}

/** Aclaración de la escala de 9 cuando todavía no se sabe qué nueve se juega: dice la escala sin nombrar un nueve. */
export const ACLARACION_NUEVE_SIN_SALIDA = '9 hoyos'

/**
 * Aclaración de un número ya en la escala de `hoyos` (p. ej. el HCP de una pareja que fija el comité) cuando el hoyo de
 * salida puede faltar: con salida, la de `aclaracionDeLaEscala` («Front 9»/«Back 9»); sin ella, «9 hoyos» (en 9 hoyos
 * callar la escala invita a escribir el de 18); en 18, nada.
 */
export function aclaracionDeLosHoyos(hoyos: 9 | 18, hoyoInicio: HoyoDeSalidaDelTorneo | null): string | null {
  if (hoyos !== 9) return null
  return hoyoInicio == null ? ACLARACION_NUEVE_SIN_SALIDA : aclaracionDeLaEscala({ hoyos: 9, hoyoInicio })
}

/**
 * Aclaración del HCP de UN jugador (la columna y la celda de la lista, la casilla del alta): «9 hoyos» solo si el
 * torneo calcula con WHS. Sin WHS no hay HCP de los 9 que se juegan (no hay ratings de 9 con qué medirlo): el número
 * del inscrito es el que guardó el comité y rotularlo «9 hoyos» sería afirmar una escala que nadie calculó (revisión
 * Fable #1024, 3ª vuelta).
 * El de la PAREJA escrito por el comité es otra cosa: va en la escala de 9 en cualquier modo y se juega tal cual
 * (`handicapsDeEquipoDelComite`), así que su casilla usa `aclaracionDeLaEscala` directo.
 */
export function aclaracionDelHcpDelJugador(
  escala: EscalaDelHcpVisible,
  hcpCalcMode: string | null | undefined,
): string | null {
  return esModoHcpWhs(hcpCalcMode) ? aclaracionDeLaEscala(escala) : null
}
