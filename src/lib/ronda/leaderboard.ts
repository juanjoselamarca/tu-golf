// ─── Cálculo del leaderboard individual (puro, testeable) ───────────────────
// Extraído del componente monolítico [codigo]/page.tsx (job "Resultados v2").
// Behavior-preserving: mismo cálculo y mismo orden que el bloque inline previo.

import { getVsPar, getVsParNeto, getHolesPlayed } from '@/lib/ronda/helpers'
import { puntosStablefordHoyo } from '@/golf/core/scoring'
import type { TablaStableford } from '@/golf/core/stableford-score'
import { handicapQueJuega } from '@/golf/core/rules'
import { normalizeStrokeIndexMap } from '@/golf/core/stroke-index'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { hasPlayData } from '@/golf/leaderboard/board-rules'
import { etiquetasDePosicion } from '@/golf/core/posiciones'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import type { Jugador, ModoJuego, FormatoJuego } from '@/types/ronda'

/** Entrada del leaderboard: jugador + métricas derivadas. */
export type LeaderboardEntry = Jugador & {
  /** vsPar usado para ordenar/mostrar según modo (neto o gross). */
  vsPar: number
  vsParGross: number
  vsParNeto: number
  courseHcp: number
  holesPlayed: number
  stablefordPts: number
  /** Ronda neto y el jugador no tiene hándicap: compite solo en gross. Va al final, sin posición, neto ni puntos. */
  sinIndice: boolean
}

export interface BuildLeaderboardArgs {
  jugadores: Jugador[]
  holes: number
  /** Hoyo de salida de la ronda (`rondas_libres.hoyo_inicio`). Una de 9 desde el 10 juega 10..18. */
  hoyoInicio?: number | null
  parMap: Record<number, number>
  siMap: Record<number, number>
  courseHcpMap: Record<string, number>
  modoJuego: ModoJuego
  formatoJuego: FormatoJuego
  /**
   * La tabla de puntos de la ronda (`tablaStablefordDeLaRonda`): la propia del torneo en la tarjeta de un grupo, la
   * oficial en una ronda libre suelta. Obligatoria: quien arma el board no puede olvidarla y puntuar con la oficial.
   */
  tablaStableford: TablaStableford
  /**
   * Los que sabemos que no tienen índice (`idsSinIndice`). No incluye al que tiene uno que este visor no ve.
   * Ausente solo donde el hándicap no juega (en vivo público, gross).
   */
  sinIndice?: ReadonlySet<string>
}

/**
 * Construye el leaderboard ordenado:
 * - en neto, los sin índice van al final de todo: compiten solo en gross;
 * - jugadores sin hoyos jugados van al final;
 * - stableford ordena por puntos descendente;
 * - el resto ordena por vsPar ascendente (menos golpes = mejor).
 */
export function buildLeaderboard({
  jugadores,
  holes,
  hoyoInicio,
  parMap,
  siMap,
  courseHcpMap,
  modoJuego,
  formatoJuego,
  tablaStableford,
  sinIndice,
}: BuildLeaderboardArgs): LeaderboardEntry[] {
  // Timba libre: no hay tabla por golpes ni por neto (gana el que suma puntos) y, sin el course handicap de los
  // otros, el neto caería a hándicap 0. Sus puntos se leen solo de `GET /juego` (spec, "Para el PR C").
  if (esJuegoConPlata(formatoJuego)) return []
  const isNetoMode = modoJuego === 'neto'
  const isStableford = formatoJuego === 'stableford'

  // Normaliza el stroke index a una permutación válida 1..holes. El catálogo de
  // muchas canchas chilenas tiene el SI con duplicados/huecos (47/69 al 24-jun-2026);
  // sin esto, la alocación de golpes (strokesRecibidosEnHoyo) cuenta mal los hoyos
  // con SI bajo y el net 18h sale +2/+3 de más (bug de campo "net +12 Don Jorge").
  const hoyos = hoyosDeLaRonda(hoyoInicio, holes)
  const siMapNorm = normalizeStrokeIndexMap(siMap, holes, hoyos)

  return [...jugadores]
    .map(j => {
      const vsParGross = getVsPar(j.scores, holes, parMap, hoyos)
      const soloGross = isNetoMode && (sinIndice?.has(j.id) ?? false)
      const courseHcp = courseHcpMap[j.id] ?? Math.round(j.handicap ?? 0)
      const vsParNeto = soloGross ? vsParGross : getVsParNeto(j.scores, holes, parMap, siMapNorm, courseHcp, hoyos)
      const vsPar = isNetoMode ? vsParNeto : vsParGross
      const holesPlayed = getHolesPlayed(j.scores, holes, hoyos)
      let stablefordPts = 0
      if (isStableford && !soloGross) {
        for (const h of hoyos) {
          const s = j.scores[String(h)] ?? (j.scores as Record<number, number>)[h]
          if (s != null) {
            const si = siMapNorm[h]
            const par = parMap[h] ?? 4
            stablefordPts += puntosStablefordHoyo(s, par, handicapQueJuega(modoJuego, courseHcp), si, holes, tablaStableford)
          }
        }
      }
      return { ...j, vsPar, vsParGross, vsParNeto, courseHcp, holesPlayed, stablefordPts, sinIndice: soloGross }
    })
    .sort((a, b) => {
      if (a.sinIndice !== b.sinIndice) return a.sinIndice ? 1 : -1
      if (a.holesPlayed === 0 && b.holesPlayed === 0) return 0
      if (a.holesPlayed === 0) return 1
      if (b.holesPlayed === 0) return -1
      if (isStableford && !a.sinIndice) return b.stablefordPts - a.stablefordPts
      return a.vsPar - b.vsPar
    })
}

/** Los golpes anotados en los hoyos de la ronda (nunca un par supuesto más el vs par). */
export function golpesDeLaTarjeta(scores: Readonly<Record<string, number | null | undefined>> | null | undefined, hoyos: readonly number[]): number {
  return hoyos.reduce((t, h) => t + (scores?.[String(h)] ?? 0), 0)
}

/**
 * Posición de cada fila de buildLeaderboard con empates estilo golf ("1", "T2", "T2", "4").
 * Mismo criterio que el orden: puntos en stableford, vsPar del modo en el resto. La ronda libre no
 * tiene countback, así que el mismo score es empate aunque el orden los separe. Sin hoyos = null; en neto, sin índice = null.
 */
export function posicionesDelLeaderboard(
  entries: readonly LeaderboardEntry[],
  formatoJuego: FormatoJuego,
): (string | null)[] {
  const isStableford = formatoJuego === 'stableford'
  return etiquetasDePosicion(
    entries,
    (a, b) => (isStableford ? a.stablefordPts === b.stablefordPts : a.vsPar === b.vsPar),
    { sinPosicion: e => e.holesPlayed === 0 || e.sinIndice },
  )
}

/**
 * Fuente única de "¿hay puntajes para mostrar en esta ronda?".
 *
 * El puntaje puede vivir en DOS lugares según la modalidad:
 *  - individual / best_ball → en cada jugador (`holesPlayed > 0`)
 *  - scramble / foursome    → en el equipo, no en el jugador
 *
 * Los equipos llegan como el ranking de `rankTeams` (`holesPlayed` = hoyos DE LA
 * RONDA con score), la misma cuenta con que el cuadro ganador y la imagen deciden
 * si hay resultado. Antes se miraban las claves crudas de `scores`: un score de un
 * hoyo fuera de la ronda (una ronda recortada de 18 a 9 después de anotar) mostraba
 * el botón de compartir y después no había nada que compartir (PR #757, 5ª vuelta).
 *
 * Salvedad: `rankTeams` devuelve `[]` sin pares de la cancha (cancha escrita a mano),
 * y en bola compartida el leaderboard no tiene hoyos: ahí da false aunque el equipo
 * haya anotado, porque no hay resultado que mostrar. Por eso "Copiar link" tiene su
 * propia regla: `mostrarCopiarLink`.
 *
 * Reemplaza los 3 predicados inconsistentes que vivían inline en la pantalla
 * de resultados (uno miraba `leaderboard[0]`, otro `leaderboard.some(...)`).
 * NO depende del orden del leaderboard.
 */
export function rondaTieneDatos(
  leaderboard: ReadonlyArray<{ holesPlayed: number }>,
  equipos: ReadonlyArray<{ holesPlayed: number }>,
): boolean {
  return leaderboard.some(j => hasPlayData(j)) || equipos.some(e => hasPlayData(e))
}

/**
 * ¿La pantalla de la ronda ofrece "Copiar link"? Con cancha, solo cuando hay datos.
 * Sin pares (cancha escrita a mano) no se puede saber si hay resultado, porque el
 * ranking de equipos sale vacío: ahí se ofrece siempre, para no perder el link de
 * una ronda por equipos que sí anotó.
 */
export function mostrarCopiarLink(hayDatos: boolean, tieneCancha: boolean): boolean {
  return hayDatos || !tieneCancha
}

/**
 * ¿La ronda cerrada ofrece "Ver mis estadísticas →"? Solo con sesión y a quien jugó la ronda: a un espectador
 * (siguió el link del grupo) la ronda no le suma nada a sus estadísticas (QA Timba 17-nov). Sin sesión no: el pie de
 * la página ya invita a crear cuenta (`InvitacionACrear`, 30-dic) y dos pedidos de cuenta seguidos competían.
 */
export function mostrarVerMisEstadisticas(
  currentUserId: string | null | undefined,
  jugadores: ReadonlyArray<{ user_id?: string | null }>,
): boolean {
  if (!currentUserId) return false
  return jugadores.some(j => j.user_id === currentUserId)
}
