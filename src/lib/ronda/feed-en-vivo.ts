/**
 * FUENTE ÚNICA de lo que escribe la tarjeta del feed público (`/en-vivo`) sobre el
 * formato y el score de una ronda.
 *
 * El feed (`/api/en-vivo`) es público y el CDN lo cachea igual para todos, así que
 * sólo lleva golpes BRUTOS (decisión de Juanjo, 08-oct-2026; `vistaPublica`). En una
 * ronda NETO eso es la "clasificación bruta", y la tarjeta tiene que decirlo: el chip
 * ("Stroke Play Neto · en gross") y cada score con "Gross" delante, como la tarjeta de equipo
 * del scorer ("Gross +9 · 45"). Sin eso, "+7 en 12 hoyos" en una ronda Stroke Play
 * Neto se leía como el neto (lo marcó el revisor de RRSS, 09-nov-2026).
 */
import { formatLabel, nombreDelModo } from '@/golf/core/rules'
import { formatVsPar } from '@/golf/share/vs-par'
import { formatPuntosStableford } from '@/golf/leaderboard/formato-score'
import { COPY_CHIP_BRUTO, COPY_SCORE_BRUTO } from '@/lib/vista-publica-copy'
import { etiquetasDePosicion } from '@/golf/core/posiciones'
import { isMatchPlayFormat } from '@/golf/formats'

/** Lo que la tarjeta necesita saber de una ronda del feed. */
export interface RondaDelFeed {
  formato_juego: string
  /** false en Stableford neto: sin puntos, golpes brutos. */
  muestra_puntos?: boolean
  /** true = ronda NETO publicada en bruto (`vistaPublica(...).soloBruto`, decidido en el servidor). */
  clasificacion_bruta?: boolean
}

/**
 * ¿Lo que se publica es la clasificación bruta de una ronda neto? Lo decide el
 * servidor (`clasificacion_bruta`). Si el campo falta (respuesta cacheada en el CDN
 * de antes de publicarse), se deduce lo único deducible: Stableford sin puntos.
 */
export function esClasificacionBruta(ronda: RondaDelFeed): boolean {
  return ronda.clasificacion_bruta ?? (ronda.formato_juego === 'stableford' && ronda.muestra_puntos === false)
}

/** ¿La ronda publica puntos Stableford? Sólo Stableford GROSS (`muestra_puntos`). */
export function publicaPuntos(ronda: RondaDelFeed): boolean {
  return ronda.formato_juego === 'stableford' && ronda.muestra_puntos !== false
}

/**
 * Chip de formato de la tarjeta. Con la clasificación bruta dice la modalidad REAL (neto) y qué se ve:
 * "Stroke Play Neto · en gross". Antes decía "Stroke Play · bruto" y se leía como una ronda gross: Juanjo
 * reportó «la modalidad está equivocada» y «bruto no existe en golf» (inbox 45223c6c, 27-nov).
 */
export function chipDeFormato(ronda: RondaDelFeed): string {
  return esClasificacionBruta(ronda)
    // El neto se nombra siempre, también en Stableford (formatLabel no le pone sufijo): es lo que el chip aclara.
    ? `${formatLabel(ronda.formato_juego)} ${nombreDelModo('neto')} · ${COPY_CHIP_BRUTO}`
    : formatLabel(ronda.formato_juego)
}

export interface ScoreDeLaFila {
  /** "Gross" delante del vs par en la clasificación bruta; null cuando no hay nada que aclarar. */
  etiqueta: string | null
  /** Puntos Stableford ("19 pts") o resultado vs par ("+7", "E"). */
  valor: string
}

/** Cómo se escribe el score de una fila del feed, con el mismo criterio con que se ordena. */
export function scoreDeLaFila(ronda: RondaDelFeed, fila: { vsPar: number; stablefordPts: number | null }): ScoreDeLaFila {
  if (publicaPuntos(ronda) && fila.stablefordPts != null) {
    return { etiqueta: null, valor: formatPuntosStableford(fila.stablefordPts, { conUnidad: true }) }
  }
  return { etiqueta: esClasificacionBruta(ronda) ? COPY_SCORE_BRUTO : null, valor: formatVsPar(fila.vsPar) }
}

/** Lo que la tarjeta necesita de cada jugador para ordenarlo y numerarlo. */
export interface JugadorDelFeed {
  nombre: string
  holesCompleted: number
  vsPar: number
  stablefordPts: number | null
}

/**
 * Filas de la tarjeta en orden, cada una con su posición estilo golf ("1", "T2",
 * "T2", "4"; `null` = sin hoyos jugados, sin posición).
 *
 * Orden: los que jugaron primero, por puntos (Stableford que publica puntos) o
 * por vs par; dentro de un mismo score, por NOMBRE. El nombre sólo estabiliza el
 * orden entre refrescos (sin él, el orden de llegada del feed hacía bailar las
 * filas): NO desempata. Dos jugadores con el mismo score comparten posición. En
 * vivo no hay countback: las tarjetas no están terminadas.
 */
export function filasDeLaTarjeta<J extends JugadorDelFeed>(
  ronda: RondaDelFeed,
  jugadores: readonly J[],
): { jugador: J; posicion: string | null }[] {
  const porPuntos = publicaPuntos(ronda)
  const score = (j: J) => (porPuntos ? -(j.stablefordPts ?? 0) : j.vsPar) // menor = mejor
  const sinHoyos = (j: J) => j.holesCompleted === 0
  const ordenados = [...jugadores].sort((a, b) => {
    if (sinHoyos(a) !== sinHoyos(b)) return sinHoyos(a) ? 1 : -1
    if (!sinHoyos(a)) {
      const porScore = score(a) - score(b)
      if (porScore !== 0) return porScore
    }
    return (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es', { sensitivity: 'base' })
  })
  const posiciones = etiquetasDePosicion(ordenados, (a, b) => score(a) === score(b), { sinPosicion: sinHoyos })
  return ordenados.map((jugador, i) => ({ jugador, posicion: posiciones[i] }))
}

/** Una tarjeta del feed por torneo: sus grupos o matches en cancha, juntos, con link a su marcador. */
export interface TorneoEnElFeed {
  slug: string
  nombre: string
  formato_juego: string
  course_name: string
  /** Grupos o matches del torneo en cancha ahora. */
  enCancha: number
  /** Personas en cancha (suma de los grupos). */
  jugadores: number
  /** La salida más temprana: de ahí el «Hace Xh». */
  inicio: string
  /** ¿Algún grupo jugó ya un hoyo? Sin eso la tarjeta dice «Por comenzar», no «Hace 24m». */
  empezado: boolean
}

interface RondaConTorneo {
  torneo?: { slug: string; nombre: string; formato?: string | null } | null
  formato_juego: string
  course_name: string
  inicio: string
  totalJugadores: number
  maxHolesCompleted: number
}

/**
 * Separa las rondas de torneo (una tarjeta por torneo) de las rondas libres (una tarjeta cada una). Sin esto, una copa
 * de 6 matches salía como 6 tarjetas «Match Play» sueltas, sin el nombre del torneo ni los equipos (revisión del
 * espectador, LB Open 10-dic). El orden de los torneos es el de su primera ronda en el feed.
 */
export function separarPorTorneo<T extends RondaConTorneo>(rondas: readonly T[]): { torneos: TorneoEnElFeed[]; sueltas: T[] } {
  const torneos = new Map<string, TorneoEnElFeed>()
  const sueltas: T[] = []
  for (const r of rondas) {
    if (!r.torneo) { sueltas.push(r); continue }
    const t = torneos.get(r.torneo.slug)
    if (!t) {
      torneos.set(r.torneo.slug, {
        slug: r.torneo.slug, nombre: r.torneo.nombre, formato_juego: r.torneo.formato || r.formato_juego, course_name: r.course_name,
        enCancha: 1, jugadores: r.totalJugadores, inicio: r.inicio, empezado: r.maxHolesCompleted > 0,
      })
      continue
    }
    t.enCancha += 1
    t.jugadores += r.totalJugadores
    t.empezado ||= r.maxHolesCompleted > 0
    if (r.inicio < t.inicio) t.inicio = r.inicio
  }
  return { torneos: [...torneos.values()], sueltas }
}

/** «6 matches en cancha» / «1 grupo en cancha»; antes del primer hoyo, solo «6 matches» (aún no hay nadie en cancha). */
export function enCanchaDelTorneo(t: Pick<TorneoEnElFeed, 'formato_juego' | 'enCancha'> & { empezado?: boolean }): string {
  const match = isMatchPlayFormat(t.formato_juego)
  const unidad = match ? (t.enCancha === 1 ? 'match' : 'matches') : (t.enCancha === 1 ? 'grupo' : 'grupos')
  return t.empezado === false ? `${t.enCancha} ${unidad}` : `${t.enCancha} ${unidad} en cancha`
}
