/**
 * Desempate por countback (USGA).
 *
 * Orden de comparación:
 *  1. Back 9  (hoyos 10-18)
 *  2. Back 6  (hoyos 13-18)
 *  3. Back 3  (hoyos 16-18)
 *  4. Hoyo 18 solo
 *  5. Card-off hoyo a hoyo desde el 1
 *
 * Funciona con cualquier modo: gross, neto, o stableford.
 */

export type CountbackMode = 'lower_wins' | 'higher_wins'

export interface CountbackPlayer {
  id: string
  name: string
  /** Scores por hoyo: índice 0 = hoyo 1, índice 17 = hoyo 18 */
  scores: number[]
  /** Score primario que generó el empate (gross total, neto total, puntos stableford) */
  primaryScore: number
}

export interface CountbackResult {
  id: string
  name: string
  primaryScore: number
  /** true si se resolvió por countback (no fue el único en su posición original) */
  resolvedByCountback: boolean
  /** Etiqueta para mostrar en leaderboard, ej: "(countback)" */
  annotation: string
  /**
   * Subgrupo de empate DENTRO del grupo que llegó empatado: 0, 1, 2… en el orden
   * final. Dos resultados consecutivos con el mismo `primaryScore` y el mismo
   * `subgrupo` siguen empatados después del countback (tarjetas idénticas en
   * todos los segmentos); si el countback los separó, el subgrupo cambia. Es lo
   * que lee una tabla para decidir si va "T" (`etiquetasDePosicion`).
   */
  subgrupo: number
}

/** Suma un rango de scores (hoyos 1-indexed: from y to inclusive) */
function sumRange(scores: number[], from: number, to: number): number {
  let total = 0
  for (let i = from - 1; i < to && i < scores.length; i++) {
    total += scores[i]
  }
  return total
}

/**
 * Segmentos de countback USGA según el nº de hoyos de la ronda.
 * Se comparan los últimos 9/6/3/1 hoyos (18h) o los últimos 6/3/1 (9h): un
 * segmento igual o mayor que la ronda se descarta (repetiría la tarjeta entera,
 * que es el empate mismo). En 18h da exactamente [10,18],[13,18],[16,18],[18,18].
 */
function countbackSegments(holeCount: number): [number, number][] {
  return [9, 6, 3, 1]
    .filter((k) => k < holeCount)
    .map((k) => [holeCount - k + 1, holeCount] as [number, number])
}

/** Anotaciones que el motor pega al nombre (`rank-entries`): quedan empatados o el countback los separó. */
export const ANOTACION_EMPATE = '(empate)'
export const ANOTACION_DESEMPATE = '(desempate)'

/**
 * El desempate del motor en palabras, para la línea de la tabla que muestra dos scores iguales en posiciones
 * distintas. Sale de los MISMOS segmentos que `compareCountback` (si cambia el motor, cambia el texto):
 * 9 hoyos → «Empate en neto: desempata el neto de los últimos 6 y 3 hoyos de la tarjeta, después el del último y
 * luego hoyo a hoyo desde el primero.»; 18 → «…de los últimos 9, 6 y 3 hoyos…». `medida`: lo que empata y lo que se
 * suma en cada tramo («neto», «gross»); null = «Empate: …» sin nombrarla.
 * Por qué cada palabra (Fable #1000): «el neto de» — la tarjeta a la vista es bruta y sumarla da a veces el ganador
 * contrario; «de la tarjeta» — el motor ordena por número de hoyo, y quien salió por el 10 leería «últimos 9» como
 * 1-9; «desde el primero» — el card-off compara del primer hoyo hacia adelante, no del último hacia atrás.
 */
export function textoDelDesempate(holeCount: number, medida: string | null): string {
  const empate = medida ? `Empate en ${medida}` : 'Empate'
  const plural = medida === 'puntos'
  const { lista, hay, conElUltimo } = tramosEnPalabras(holeCount)
  const cierre = 'hoyo a hoyo desde el primero'
  if (!hay && !conElUltimo) return `${empate}: desempata ${cierre}.`
  const el = plural ? 'los' : 'el'
  const de = medida ? `${el} ${medida} de ` : ''
  const tramos = hay
    ? `${de}los últimos ${lista} hoyos de la tarjeta${conElUltimo ? `, después ${medida ? `${el} del` : 'el'} último` : ''}`
    : `${medida ? `${el} ${medida} del` : 'el'} último hoyo`
  return `${empate}: ${medida && !plural ? 'desempata' : 'desempatan'} ${tramos} y luego ${cierre}.`
}

/** Los tramos de más de un hoyo («9, 6 y 3») y si además se compara el último solo. */
function tramosEnPalabras(holeCount: number): { lista: string; hay: boolean; conElUltimo: boolean } {
  const largos = countbackSegments(holeCount).map(([from, to]) => to - from + 1)
  const varios = largos.filter((k) => k > 1)
  const lista = varios.length <= 1 ? varios.join('') : `${varios.slice(0, -1).join(', ')} y ${varios[varios.length - 1]}`
  return { lista, hay: varios.length > 0, conElUltimo: largos.includes(1) }
}

/**
 * La línea bajo una tabla con desempatados: `textoDelDesempate` y, en neto, cómo se restan los golpes. Sin eso, quien
 * suma los últimos 9 con otro método (la mitad del hándicap) llega a otro ganador (#1199).
 */
export function notaDelDesempate(holeCount: number, medida: string | null): string {
  const texto = textoDelDesempate(holeCount, medida)
  return medida === 'neto' ? `${texto} Los golpes se restan hoyo a hoyo por stroke index.` : texto
}

/** La opción del organizador: «Desempatar por últimos 9, 6 y 3»; en 9 hoyos, «…últimos 6 y 3». */
export function opcionDeUltimosHoyos(holeCount: number): string {
  return `Desempatar por últimos ${tramosEnPalabras(holeCount).lista}`
}

/**
 * Compara dos jugadores empatados por countback.
 * Retorna <0 si a gana, >0 si b gana, 0 si siguen empatados.
 *
 * `holeCount` = nº de hoyos de la ronda (18 o 9). Determina los segmentos de
 * back-count; por defecto 18 para no cambiar el path de 18 hoyos.
 */
function compareCountback(
  a: CountbackPlayer,
  b: CountbackPlayer,
  mode: CountbackMode,
  holeCount: number = 18
): number {
  const sign = mode === 'higher_wins' ? -1 : 1

  // Rangos de countback USGA relativos al nº de hoyos jugados.
  const ranges = countbackSegments(holeCount)

  for (const [from, to] of ranges) {
    const sumA = sumRange(a.scores, from, to)
    const sumB = sumRange(b.scores, from, to)
    if (sumA !== sumB) return (sumA - sumB) * sign
  }

  // Card-off: hoyo a hoyo desde el 1
  const maxHoles = Math.min(a.scores.length, b.scores.length)
  for (let i = 0; i < maxHoles; i++) {
    const diff = a.scores[i] - b.scores[i]
    if (diff !== 0) return diff * sign
  }

  return 0 // verdadero empate total
}

/**
 * Aplica countback USGA a un grupo de jugadores empatados.
 *
 * @param players - Jugadores con el mismo score primario
 * @param mode - 'lower_wins' para stroke play (gross/neto), 'higher_wins' para stableford
 * @returns Array ordenado con anotaciones de countback
 */
export function applyCountback(
  players: CountbackPlayer[],
  mode: CountbackMode = 'lower_wins',
  holeCount: number = 18
): CountbackResult[] {
  if (players.length <= 1) {
    return players.map((p) => ({
      id: p.id,
      name: p.name,
      primaryScore: p.primaryScore,
      resolvedByCountback: false,
      annotation: '',
      subgrupo: 0,
    }))
  }

  const sorted = [...players].sort((a, b) => compareCountback(a, b, mode, holeCount))

  let subgrupo = 0
  return sorted.map((p, idx) => {
    if (idx > 0 && compareCountback(sorted[idx - 1], p, mode, holeCount) !== 0) subgrupo++
    // Verificar si realmente se separó de los demás
    const stillTied =
      (idx > 0 && compareCountback(sorted[idx - 1], p, mode, holeCount) === 0) ||
      (idx < sorted.length - 1 && compareCountback(p, sorted[idx + 1], mode, holeCount) === 0)

    const wasResolved = !stillTied && players.length > 1

    return {
      id: p.id,
      name: p.name,
      primaryScore: p.primaryScore,
      resolvedByCountback: wasResolved,
      annotation: wasResolved ? ANOTACION_DESEMPATE : stillTied ? ANOTACION_EMPATE : '',
      subgrupo,
    }
  })
}

/**
 * Dado un leaderboard completo, agrupa empatados y aplica countback.
 * Los jugadores ya deben venir ordenados por su score primario.
 *
 * @param players - Leaderboard ordenado por primaryScore
 * @param mode - 'lower_wins' o 'higher_wins'
 * @returns Leaderboard re-ordenado con anotaciones de countback
 */
export function resolveLeaderboardTies(
  players: CountbackPlayer[],
  mode: CountbackMode = 'lower_wins',
  holeCount: number = 18
): CountbackResult[] {
  const results: CountbackResult[] = []

  let i = 0
  while (i < players.length) {
    // Encontrar grupo de empatados
    let j = i + 1
    while (j < players.length && players[j].primaryScore === players[i].primaryScore) {
      j++
    }

    const tiedGroup = players.slice(i, j)
    if (tiedGroup.length === 1) {
      results.push({
        id: tiedGroup[0].id,
        name: tiedGroup[0].name,
        primaryScore: tiedGroup[0].primaryScore,
        resolvedByCountback: false,
        annotation: '',
        subgrupo: 0,
      })
    } else {
      results.push(...applyCountback(tiedGroup, mode, holeCount))
    }

    i = j
  }

  return results
}
