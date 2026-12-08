/**
 * Equipos de club (scramble rápido, plan docs/superpowers/plans/2026-11-23-scramble-rapido.md):
 * equipos que entran a una ronda libre solo con su nombre y el hándicap que les da el club, sin jugadores.
 *
 * FUENTE ÚNICA de las reglas del modo: cuántos equipos, en cuántos hoyos, qué hándicap vale, cómo se graba y
 * quién anota. La usan el validador (UI y servidor) y POST /api/ronda-libre/create.
 */

import type { ModoJuego } from '@/golf/core/rules'
import type { HandicapsDeEquipo } from '@/golf/formats/team-handicap'

/** El único formato que admite equipos de club: en scramble el equipo juega una bola y un solo número. */
export function admiteEquiposDeClub(formato: string): boolean {
  return formato === 'scramble'
}

/** Tope de equipos del modo. */
export const MAX_EQUIPOS_DE_CLUB = 4

/** Hoyos en que se juega el modo. 27 no: el formulario solo ofrece 9 y 18. */
export const HOYOS_DE_EQUIPOS_DE_CLUB = [9, 18] as const

/** Quién anota: un celular para todos los equipos o uno por equipo (el segundo necesita cuenta). */
export const OPCIONES_QUIEN_ANOTA = ['uno', 'cada_equipo'] as const
export type QuienAnota = (typeof OPCIONES_QUIEN_ANOTA)[number]

/**
 * `ronda_equipos.handicap_origen` (CHECK `ronda_equipos_handicap_origen_check`):
 *  - 'calculado': el default; el hándicap sale de los índices de los jugadores.
 *  - 'club': equipo de club, entra solo con su nombre y el hándicap del club, SIN jugadores (marca explícita, no
 *    inferida de "equipo con menos de 2 miembros").
 *  - 'comite': pareja de torneo real (sus jugadores se muestran, anotan y guardan historial) cuyo hándicap lo
 *    escribió el comité (`tournament_groups.handicap_comite`, LB Open). No es de club.
 */
export const ORIGENES_DE_HANDICAP = ['calculado', 'club', 'comite'] as const
export type HandicapOrigen = (typeof ORIGENES_DE_HANDICAP)[number]

/** Lo leído de la base como origen. Un valor ausente o desconocido (lectura vieja) es 'calculado', el default. */
export function leerHandicapOrigen(v: unknown): HandicapOrigen {
  return (ORIGENES_DE_HANDICAP as readonly unknown[]).includes(v) ? (v as HandicapOrigen) : 'calculado'
}

/**
 * FUENTE ÚNICA: el hándicap del equipo está FIJADO y no se recalcula (club o comité). Mover un inscrito o corregir
 * el índice de un miembro no lo toca. Espejo SQL: el trigger `ronda_equipos_handicap_de_club_solo_por_rpc`.
 * Ojo: no confundir con `esEquipoDeClub` (equipo SIN jugadores), que el comité no es.
 */
export function handicapDeEquipoFijado(equipo: { handicap_origen?: HandicapOrigen | null }): boolean {
  return equipo.handicap_origen === 'club' || equipo.handicap_origen === 'comite'
}

export function esHoyosDeEquiposDeClub(holes: number): boolean {
  return (HOYOS_DE_EQUIPOS_DE_CLUB as readonly number[]).includes(holes)
}

/**
 * Hándicap de club más alto que se acepta: 2 golpes por hoyo (36 en 18 hoyos, 18 en 9; decisión de producto).
 * Queda dentro de lo que `calcularScramble` reparte completo sobre el stroke index de los hoyos jugados (hasta 3
 * por hoyo, `strokesRecibidosEnHoyo`). En 9 hoyos el número del club se usa tal cual (no se parte), por eso su
 * techo es el de 9 hoyos y no 36.
 */
export function handicapDeClubMaximo(holes: number): number {
  return 2 * holes
}

/** Entero de 0 al máximo de esos hoyos. Sin plus (el teclado numérico del iPhone no tiene signo menos) ni decimales. */
export function esHandicapDeClubValido(v: unknown, holes: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= handicapDeClubMaximo(holes)
}

/**
 * Hándicap de pareja/equipo que escribe el comité en un torneo (`tournament_groups.handicap_comite`, LB Open), en la
 * escala del HCP visible del torneo (`escalaDelHcpVisible`, `hoyos`):
 *  - 18 por regla general (Juanjo 12-nov y 02-dic): a los hoyos de la ronda lo convierte `handicapsDeEquipoDelComite`;
 *  - 9 en las copas de 9 hoyos del LB Open (excepción Juanjo 8-dic): el comité escribe el de los 9 que se juegan, y
 *    se juega tal cual.
 * Entero de 0 al máximo de esa escala (36 o 18); el CHECK de la columna (0..36) cubre las dos.
 */
export function esHandicapDelComiteValido(v: unknown, hoyos: 9 | 18): v is number {
  return esHandicapDeClubValido(v, hoyos)
}

/** Tope del hándicap del comité en esa escala: 36 a 18 hoyos (el del CHECK de la columna), 18 a 9. */
export function handicapDelComiteMaximo(hoyos: 9 | 18): number {
  return handicapDeClubMaximo(hoyos)
}

/**
 * Lo que el campo del hándicap deja escribir: dígitos y un separador decimal (coma o punto), no más de 4
 * caracteres. Un decimal se deja escribir a propósito: lo frena el validador con su frase («sin decimales») en vez
 * de que el campo se trague la coma y "8,5" quede como 85. Lo usan el formulario de Nueva ronda y el scorer.
 */
export function textoDeHandicapDeClub(crudo: string): string {
  return crudo.replace(/[^0-9.,]/g, '').slice(0, 4)
}

/** El número escrito, o `null` si el campo está vacío. "8,5" → 8.5 (lo rechaza `esHandicapDeClubValido`). */
export function handicapDeClubDesdeTexto(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.')
  if (!limpio) return null
  // "8,5,1" o "." no son un número: quedan NaN y el validador los rechaza por rango, igual que un decimal.
  return Number(limpio)
}

/** Lo mínimo de un equipo para saber si le falta el hándicap del club. */
interface EquipoConHandicapDeClub {
  handicap_origen?: HandicapOrigen | null
  handicap_equipo?: number | null
}

/**
 * FUENTE ÚNICA: al equipo le falta el hándicap del club. Ronda neto, equipo de club y sin número (se crea sin él y
 * se escribe en la ronda, plan docs/plans/2026-11-28-hcp-equipo-de-club-despues.md). Mientras falte, el motor lo
 * juega como 0 (neto = gross): la UI no muestra «HCP 0», muestra que falta, y la ronda no se cierra.
 * Espejo SQL: `public.ronda_libre_equipo_falta_handicap(modo, origen, handicap)`.
 */
/** El equipo juega con el hándicap que le dio el club: equipo de club en una ronda neta (en gross no lleva). */
export function llevaHandicapDeClub(equipo: { handicap_origen?: HandicapOrigen | null }, modo: ModoJuego | string | null | undefined): boolean {
  return modo === 'neto' && esEquipoDeClub(equipo)
}

export function faltaHandicapDeClub(equipo: EquipoConHandicapDeClub, modo: ModoJuego | string | null | undefined): boolean {
  return llevaHandicapDeClub(equipo, modo) && equipo.handicap_equipo == null
}

/**
 * Relectura de fondo (poll) de un equipo de club: si el servidor todavía no trae el hándicap y en pantalla ya está
 * (se acaba de guardar y la respuesta del poll salió antes), se conserva el de pantalla. En el servidor ese número
 * nunca vuelve a null (la RPC solo escribe enteros y el trigger bloquea el UPDATE directo), así que lo local no tapa
 * un borrado real. Revisión Fable 28-nov (P1): sin esto el chip volvía a «Poner hándicap» justo después de guardar.
 */
export function conHandicapDeClubEnPantalla<E extends EquipoConHandicapDeClub & { handicap_equipo_juego?: number | null }>(
  servidor: E,
  enPantalla: EquipoConHandicapDeClub & { handicap_equipo_juego?: number | null } | undefined,
): E {
  if (!enPantalla || !esEquipoDeClub(servidor) || servidor.handicap_equipo != null || enPantalla.handicap_equipo == null) {
    return servidor
  }
  return { ...servidor, handicap_equipo: enPantalla.handicap_equipo, handicap_equipo_juego: enPantalla.handicap_equipo_juego ?? enPantalla.handicap_equipo }
}

/** Los equipos a los que les falta (en el orden recibido). Espejo SQL: `public.ronda_libre_falta_handicap_de_club`. */
export function equiposSinHandicapDeClub<E extends EquipoConHandicapDeClub>(
  equipos: readonly E[] | null | undefined,
  modo: ModoJuego | string | null | undefined,
): E[] {
  return (equipos ?? []).filter(e => faltaHandicapDeClub(e, modo))
}

/**
 * Cómo se graba el hándicap de un equipo de club: el mismo número en `handicap_equipo` (el que se muestra) y en
 * `handicap_equipo_juego` (el que reparte golpes). Con `juego` presente, `handicapDeEquipoParaHoyos` lo usa tal
 * cual, así el motor, la tabla y la tarjeta muestran y puntúan el número del club sin tocar código. Gross: null.
 */
export function handicapsDeEquipoDeClub(v: number | null): HandicapsDeEquipo {
  return { completo: v, juego: v }
}

/**
 * `admin_mode` de la ronda, lo decide el servidor: un celular anota todo (true) salvo que se pida un celular por
 * equipo. Con un solo equipo no se pregunta y siempre es un celular.
 */
export function adminModeDeEquiposDeClub(quienAnota: QuienAnota | null, cantidadDeEquipos: number): boolean {
  return cantidadDeEquipos <= 1 || quienAnota !== 'cada_equipo'
}

/**
 * El equipo entró con el hándicap del club (sin jugadores). Una fila sin la columna (lectura vieja) no lo es, y una
 * pareja con hándicap del comité tampoco: tiene jugadores reales (`handicapDeEquipoFijado` cubre a las dos).
 */
export function esEquipoDeClub(equipo: { handicap_origen?: HandicapOrigen | null }): boolean {
  return equipo.handicap_origen === 'club'
}

/**
 * La ronda es de equipos de club: scramble y TODOS sus equipos entraron con el hándicap del club. Sin equipos no lo
 * es. Una ronda mixta (no la crea ningún camino) se trata como una de equipos de siempre.
 */
export function esRondaDeEquiposDeClub(
  formato: string | null | undefined,
  equipos: ReadonlyArray<{ handicap_origen?: HandicapOrigen | null }> | null | undefined,
): boolean {
  return !!formato && admiteEquiposDeClub(formato) && !!equipos && equipos.length > 0 && equipos.every(esEquipoDeClub)
}

/**
 * Quiénes juegan la ronda, para contarlos en el encabezado: los jugadores que juegan una tarjeta (no los que van
 * solo por estructura en un equipo de club) y los equipos. Ensayo 24-nov: una ronda de 2 equipos de club decía
 * «1 jugador» (el creador, que va por estructura). `null` en lo que no se cuenta.
 */
export function participantesDeLaRonda(
  jugadorIds: readonly string[],
  equipos: readonly EquipoConMiembros[],
): { jugadores: number | null; equipos: number | null } {
  if (equipos.length === 0) return { jugadores: jugadorIds.length, equipos: null }
  const juegan = jugadorIds.filter(id => !vaSoloPorEstructura(equipos, id)).length
  return { jugadores: juegan > 0 ? juegan : null, equipos: equipos.length }
}

/**
 * Los integrantes que se muestran de un equipo (tarjeta del scorer, tabla, cuadro ganador, imagen para
 * compartir). Un equipo de club no muestra ninguno: el creador va como miembro del primero solo para que la ronda
 * tenga su tarjeta (plan §1), no porque juegue en ese equipo.
 */
export function integrantesQueSeMuestran<T>(equipo: { handicap_origen?: HandicapOrigen | null }, integrantes: readonly T[]): T[] {
  return esEquipoDeClub(equipo) ? [] : [...integrantes]
}

/** Lo mínimo de un equipo para saber quién juega en él. */
interface EquipoConMiembros {
  jugadorIds: readonly string[]
  handicap_origen?: HandicapOrigen | null
}

/**
 * El equipo en que JUEGA el jugador: el que lo tiene como miembro y no es de club. El creador de una ronda de club
 * está en el primer equipo solo por estructura (plan §1): ese equipo no es suyo y su tarjeta no va a su historial.
 */
export function equipoQueJuega<E extends EquipoConMiembros>(equipos: readonly E[], jugadorId: string): E | undefined {
  return equipos.find(e => !esEquipoDeClub(e) && e.jugadorIds.includes(jugadorId))
}

/**
 * El jugador va en la ronda solo por estructura (miembro de un equipo de club): no jugó una tarjeta propia, así que
 * no se guarda en su historial, no mueve su índice y no se le avisa al coach.
 */
export function vaSoloPorEstructura(equipos: readonly EquipoConMiembros[], jugadorId: string): boolean {
  return equipos.some(e => esEquipoDeClub(e) && e.jugadorIds.includes(jugadorId))
}
