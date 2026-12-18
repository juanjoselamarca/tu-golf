/**
 * src/golf/torneo/trio-de-parejas.ts
 *
 * Trío en un Scramble de parejas (regla de Juanjo, 18-dic-2026; plan crear-torneo v4, PR 9). Con un número impar de
 * inscritos, UN equipo de un scramble de parejas puede ser de 3. Su hándicap es:
 *   - la asignación «oficial» de 3 jugadores, 30/20/10 del jugador de menor hándicap de cancha al de mayor. No está en
 *     la tabla del Apéndice C de las Reglas de Hándicap (trae 2 jugadores 35/15 y 4 jugadores 25/20/15/10, ambas
 *     recomendadas): es la práctica habitual de clubes que el producto adopta (`SCRAMBLE_ASIGNACION_OFICIAL[3]`,
 *     team-handicap.ts). El motor la aplica por el tamaño REAL del equipo (`porcentajesScramble(3)`), no por el
 *     `team_config.size` del torneo; o
 *   - el que fija a mano el comité (`tournament_groups.handicap_comite`), igual que en cualquier pareja.
 * Con un % personalizado para parejas no hay asignación de 3 (el organizador eligió otros números y no se le inventa
 * uno): el trío juega solo con su hándicap fijado a mano.
 *
 * Fuente única del «¿este equipo puede ser el trío?»: la usan `motivoTamanoDeEquipo` (el inicio y la lista de chequeo)
 * y `maxJugadoresDelGrupo` (el tope del «Agregar jugador» del panel). Puro: sin Supabase ni React.
 */

import { porcentajesScramble, type TeamHandicapConfig } from '@/golf/formats/team-handicap'

/** Jugadores del único equipo que puede pasarse del tamaño en un scramble de parejas. */
export const JUGADORES_DEL_TRIO = 3

/** Tamaño de equipo de un scramble de parejas (`team_config.size`). */
const JUGADORES_DE_LA_PAREJA = 2

/** ¿Es un scramble de parejas (formato scramble con `team_config.size` 2)? Solo ahí existe el trío. */
export function esScrambleDeParejas(format: string | null | undefined, tamano: number | null | undefined): boolean {
  return format === 'scramble' && tamano === JUGADORES_DE_LA_PAREJA
}

/**
 * ¿El trío tiene con qué hándicap jugar? Sí con la asignación oficial de 3 (config oficial o ausente) o con su número
 * fijado a mano por el comité. Con un personalizado de parejas y sin número a mano, no.
 */
export function trioConHandicap(handicap: TeamHandicapConfig | null | undefined, handicapComite: number | null | undefined): boolean {
  return handicapComite != null || porcentajesScramble(JUGADORES_DEL_TRIO, handicap) != null
}

/** Lo que el panel sabe para decidir si un grupo de un scramble de parejas puede recibir a un tercero. */
export interface PosibleTrio {
  /** `leerHandicapDeEquipo(team_config)`. */
  handicap: TeamHandicapConfig | null
  /** `tournament_groups.handicap_comite` del grupo. */
  handicapComite: number | null
  /** Inscritos aprobados del torneo: el trío existe solo con un número impar. */
  aprobados: number
  /** Otro grupo del torneo ya es de 3. */
  hayOtroTrio: boolean
}

/**
 * ¿Le cabe un tercero a este grupo? Scramble de parejas, número impar de aprobados (con uno par no sobra nadie) y
 * ningún OTRO trío. No mira el hándicap: con un personalizado de parejas el tercero entra y su HCP se fija a mano
 * después (`esTrioSinHandicap` lo marca; sin él no se inicia). Lo revalida «Sumarlo a un equipo de 3» con lo recién leído.
 */
export function puedeRecibirAlTercero(
  format: string | null | undefined,
  tamano: number | null | undefined,
  t: Pick<PosibleTrio, 'aprobados' | 'hayOtroTrio'>,
): boolean {
  return esScrambleDeParejas(format, tamano) && t.aprobados % 2 === 1 && !t.hayOtroTrio
}

/** ¿Este grupo puede ser el trío del scramble de parejas, con hándicap con que jugar? Ver la cabecera. */
export function puedeSerElTrio(format: string | null | undefined, tamano: number | null | undefined, t: PosibleTrio): boolean {
  return puedeRecibirAlTercero(format, tamano, t) && trioConHandicap(t.handicap, t.handicapComite)
}

/**
 * ¿Este grupo de 3 es el trío pero todavía no tiene hándicap (personalizado de parejas, sin número a mano)? Su tarjeta
 * dice que falta el HCP, no que «debería tener 2».
 */
export function esTrioSinHandicap(
  format: string | null | undefined,
  tamano: number | null | undefined,
  enElGrupo: number,
  t: PosibleTrio,
): boolean {
  return enElGrupo === JUGADORES_DEL_TRIO && puedeRecibirAlTercero(format, tamano, t) && !trioConHandicap(t.handicap, t.handicapComite)
}

/**
 * De los equipos que se pasan del tamaño en un scramble de parejas, cuál queda aceptado como EL trío: el primero de 3
 * con hándicap (`trioConHandicap`). Solo uno: con dos tríos sobran parejas por armar. Fuera de un scramble de parejas,
 * ninguno. Devuelve el índice en `pasados` o -1.
 */
export function indiceDelTrioAceptado(
  format: string | null | undefined,
  tamano: number | null | undefined,
  handicap: TeamHandicapConfig | null | undefined,
  pasados: ReadonlyArray<{ players: ReadonlyArray<unknown>; handicap_comite?: number | null }>,
): number {
  if (!esScrambleDeParejas(format, tamano)) return -1
  return pasados.findIndex((g) => g.players.length === JUGADORES_DEL_TRIO && trioConHandicap(handicap, g.handicap_comite))
}

/** ¿Algún equipo ya es de 3? Recibe cuántos aprobados tiene cada grupo. Fuente única de «hay otro trío». */
export function hayOtroTrio(aprobadosPorGrupo: Iterable<number>): boolean {
  for (const n of aprobadosPorGrupo) if (n >= JUGADORES_DEL_TRIO) return true
  return false
}

/** ¿Es una pareja completa, que puede recibir al tercero? Dos jugadores y los dos aprobados. */
export function esParejaCompleta(jugadores: number, aprobados: number): boolean {
  return jugadores === JUGADORES_DE_LA_PAREJA && aprobados === JUGADORES_DE_LA_PAREJA
}

/** Una pareja completa vista para elegir dónde entra el tercero: los números de sus dos jugadores. */
export interface ParejaParaElTrio { id: string; orden: number; indices: ReadonlyArray<number | null> }

/**
 * Scramble de parejas con uno sin pareja: a qué pareja se suma para jugar de a 3. A la más débil entre TODAS las
 * completas (las que ya estaban armadas y las nuevas): la de números más altos, para que el tercero equilibre en vez de
 * reforzar a la mejor. Las parejas con alguien sin número van al final (no se sabe cuánto suman); empate, la última.
 * El organizador lo cambia a mano si quiere. null si no hay parejas.
 */
export function parejaParaElTrio(parejas: readonly ParejaParaElTrio[]): string | null {
  const suma = (p: ParejaParaElTrio) => (p.indices.every((v) => v != null) ? p.indices.reduce<number>((a, v) => a + (v as number), 0) : null)
  const ordenadas = [...parejas].sort((a, b) => {
    const [sa, sb] = [suma(a), suma(b)]
    if (sa == null || sb == null) return sa == null && sb == null ? b.orden - a.orden : sa == null ? 1 : -1
    return sb - sa || b.orden - a.orden
  })
  return ordenadas[0]?.id ?? null
}
