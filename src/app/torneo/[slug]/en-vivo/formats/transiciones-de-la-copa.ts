// Transiciones de la copa Ryder en vivo (diseño cerrado 10-dic, ESPEC.md §2-4). Puro: lo prueba
// transiciones-de-la-copa.test.ts. Qué cambió entre dos fotos de la copa, si fue una jugada o una corrección del
// comité, qué destella, qué tira sale, si se celebra la copa y el GWI de cada foto. Los puntos, el umbral y el
// valor de cada match salen de `copa-match-play` (fuente única): acá no se recalcula el marcador.
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import { matchDeCopaTerminado, puntosPorEmpate, valorDeMatch, type LadoDeCopa } from '@/golf/formats/copa-match-play'
import { gwiDeLaCopa, type GwiDeLaCopa, type MatchParaGwiDeCopa } from '@/golf/stats/gwi-copa'
import type { JugadaDeLaTira } from '@/components/en-vivo/TiraDeLaJugada'
import { apellidosDelMatch, ladoDelJugador, orientarMatch, puntosDeCopa } from './copa-texto'

/** Hoyos de un match cuando todavía no hay tarjeta con hoyos (no debería pasar): los del match más largo, o 18. */
const HOYOS_POR_DEFECTO = 18

/**
 * Huella de lo que se ve de la copa: cambia solo si cambia algo de la tabla (estado, marcador, hoyos jugados,
 * valor) o del marcador oficial. Dos respuestas del polling con la misma huella son la misma foto.
 */
export function huellaDeLaCopa(copa: CopaEnVivo): string {
  const ms = copa.matches.map((m) => [m.id, m.estado, m.marcador, m.lider ?? '', m.jugados, m.valor, m.a.lado ?? '', m.b.lado ?? ''].join(':'))
  const mk = copa.marcador
  return [ms.join('|'), mk ? `${mk.oficial.A}-${mk.oficial.B}-${mk.decidida ?? ''}-${mk.virtual ?? ''}` : 'sin-marcador'].join('#')
}

/** Ventaja del lado A en un match en juego («2 UP» del que va arriba): + = A arriba, − = B arriba. */
export function ventajaDelLadoA(m: MatchEnVivo): number {
  if (!m.lider) return 0
  const n = Number.parseInt(m.marcador, 10)
  const hoyos = Number.isFinite(n) && n > 0 ? n : 0
  return ladoDelJugador(m, m.lider) === 'A' ? hoyos : -hoyos
}

/** El match en la forma del GWI: resultado fijo si terminó (o por cerrar); si no, ventaja y hoyos por jugar. */
export function matchParaGwi(m: MatchEnVivo, hoyosPorDefecto = HOYOS_POR_DEFECTO): MatchParaGwiDeCopa {
  const valor = valorDeMatch(m.valor)
  if (matchDeCopaTerminado(m.estado)) return { valor, resultado: m.lider ? ladoDelJugador(m, m.lider) : 'empate' }
  const total = m.hoyos.length > 0 ? m.hoyos.length : hoyosPorDefecto
  if (m.estado === 'sin_empezar') return { valor, ventajaA: 0, hoyosPorJugar: total }
  // En juego o sin terminar (tarjeta cerrada a medio match: lo resuelve el comité): se modela como si se jugara.
  return { valor, ventajaA: ventajaDelLadoA(m), hoyosPorJugar: Math.max(0, total - m.jugados) }
}

/**
 * GWI de la copa en vivo; null si la copa no tiene marcador (mal armada) o si el cálculo falla: el GWI es solo
 * presentación y nunca puede tumbar la tabla.
 */
export function gwiDeLaCopaEnVivo(copa: CopaEnVivo): GwiDeLaCopa | null {
  try {
    if (!copa.lados || !copa.marcador || copa.matches.length === 0) return null
    const largo = Math.max(0, ...copa.matches.map((m) => m.hoyos.length)) || HOYOS_POR_DEFECTO
    return gwiDeLaCopa(copa.matches.map((m) => matchParaGwi(m, largo)), copa.marcador.decidida)
  } catch {
    return null
  }
}

/**
 * Qué le pasó a un match entre dos fotos:
 * - `jugada`: se jugó al menos un hoyo más (sube `jugados`). Es lo único que se celebra.
 * - `cierre`: la tarjeta de un match ya terminado se cerró (por cerrar → cerrado, mismo resultado). No destella ni
 *   saca tira (eso pasó al terminar), pero puede ser el punto oficial que decide la copa.
 * - `correccion`: cualquier otro cambio (un score editado, una adjudicación del comité, un match que vuelve a estar
 *   en juego): sin destello, sin tira, cifras que saltan.
 * - null: nada que se vea cambió (o el match es nuevo en la tabla: se muestra quieto).
 */
export type CambioDelMatch = 'jugada' | 'cierre' | 'correccion' | null

export function cambioDelMatch(antes: MatchEnVivo | undefined, ahora: MatchEnVivo): CambioDelMatch {
  if (!antes) return null
  const mismo = antes.estado === ahora.estado && antes.marcador === ahora.marcador && antes.lider === ahora.lider
    && antes.jugados === ahora.jugados && antes.valor === ahora.valor
  if (mismo) return null
  if (ahora.jugados > antes.jugados) return 'jugada'
  if (antes.estado === 'por_cerrar' && ahora.estado === 'cerrado' && antes.marcador === ahora.marcador && antes.lider === ahora.lider
    && antes.jugados === ahora.jugados) return 'cierre'
  return 'correccion'
}

/** Clase del destello de una fila (globals.css, `ev-*`). En juego vuelve a la media fila; al terminar se asienta. */
export type DestelloDeFila = 'ev-destello-a' | 'ev-destello-b' | 'ev-destello-oro' | 'ev-cierre-a' | 'ev-cierre-b' | 'ev-cierre-oro'

export function destelloDeLaFila(m: MatchEnVivo): DestelloDeFila {
  const lado = m.lider ? ladoDelJugador(m, m.lider) : null
  if (matchDeCopaTerminado(m.estado)) return lado === 'A' ? 'ev-cierre-a' : lado === 'B' ? 'ev-cierre-b' : 'ev-cierre-oro'
  return lado === 'A' ? 'ev-destello-a' : lado === 'B' ? 'ev-destello-b' : 'ev-destello-oro'
}

/** «Punto», «2 puntos», «3 puntos» (lo que vale el match). */
function puntosDelGanador(valor: number): string {
  const v = valorDeMatch(valor)
  return v === 1 ? 'Punto' : `${v} puntos`
}

/** «Medio punto», «1 punto», «1½ puntos» (la mitad de lo que vale el match; SPEC §7). */
function puntosDelEmpate(valor: number): string {
  const n = puntosPorEmpate(valor)
  if (n === 0.5) return 'Medio punto'
  return `${puntosDeCopa(n)} ${n === 1 ? 'punto' : 'puntos'}`
}

/** Color del filete de la tira: el relleno del equipo que suma; dorado si es medio punto para cada uno. */
const COLOR_DEL_LADO: Record<LadoDeCopa, string> = { A: 'var(--copa-a)', B: 'var(--copa-b)' }

/**
 * La tira del punto de un match que acaba de terminar: «Punto Senior · Ross gana 3&2 a Lamarca», «2 puntos Senior ·
 * …», «Medio punto para cada uno · Pizarro y Navarro empatan», «Un punto para cada uno · …» (match ×2).
 */
export function tiraDelPunto(m: MatchEnVivo, lados: CopaEnVivo['lados']): JugadaDeLaTira {
  const cortos = apellidosDelMatch(m.a.nombre, m.b.nombre)
  if (!m.lider) {
    return { id: m.id, texto: `${puntosDelEmpate(m.valor)} para cada uno · ${cortos.a} y ${cortos.b} empatan`, color: 'var(--trofeo)' }
  }
  const lado = ladoDelJugador(m, m.lider)
  const otro = m.lider === 'a' ? 'b' : 'a'
  const equipo = lados?.[lado].nombre ?? ''
  const quien = `${puntosDelGanador(m.valor)}${equipo ? ` ${equipo}` : ''}`
  return { id: m.id, texto: `${quien} · ${cortos[m.lider]} gana ${m.marcador} a ${cortos[otro]}`, color: COLOR_DEL_LADO[lado] }
}

/**
 * La copa ya tiene resultado: oficial (`decidida`) o con las tarjetas por cerrar (`virtual`). Con él se acaba el GWI
 * y queda la franja fija. FUENTE ÚNICA de «la copa ya se decidió» en el en vivo.
 */
export function copaDecidida(copa: Pick<CopaEnVivo, 'marcador'>): LadoDeCopa | 'empate' | null {
  return copa.marcador?.decidida ?? copa.marcador?.virtual ?? null
}

export interface TransicionDeLaCopa {
  /** Destello de cada match que tuvo una jugada (por id). */
  destellos: Record<string, DestelloDeFila>
  /** Tiras de los puntos (matches que terminaron con una jugada). Vacío si se celebra la copa: la copa la reemplaza. */
  tiras: JugadaDeLaTira[]
  /**
   * La copa quedó decidida con esta actualización, oficial o virtual (lo que llegue primero, SPEC §7), y no por una
   * corrección del comité: se celebra. Una sola vez: cuando pasa de virtual a oficial ya no es nueva.
   */
  copa: LadoDeCopa | 'empate' | null
  /** Las cifras del GWI corren (hubo una jugada); si no, saltan. */
  gwiCorre: boolean
}

export const SIN_TRANSICION: TransicionDeLaCopa = { destellos: {}, tiras: [], copa: null, gwiCorre: false }

/**
 * Qué se anima al pasar de `antes` a `ahora` (dos fotos distintas de la copa; si la actualización no se anima, ni
 * se llama). Varios matches de la misma actualización se animan juntos. Nunca lanza: ante un dato raro, quieto.
 */
export function transicionDeLaCopa(antes: CopaEnVivo, ahora: CopaEnVivo): TransicionDeLaCopa {
  try {
    const previos = new Map(antes.matches.map((m) => [m.id, orientarMatch(m)] as const))
    const destellos: Record<string, DestelloDeFila> = {}
    const tiras: JugadaDeLaTira[] = []
    let hayJugada = false
    let hayCierre = false
    for (const original of ahora.matches) {
      const m = orientarMatch(original)
      const previo = previos.get(m.id)
      const cambio = cambioDelMatch(previo, m)
      if (cambio === 'cierre') hayCierre = true
      if (cambio !== 'jugada') continue
      hayJugada = true
      destellos[m.id] = destelloDeLaFila(m)
      if (matchDeCopaTerminado(m.estado) && previo && !matchDeCopaTerminado(previo.estado)) tiras.push(tiraDelPunto(m, ahora.lados))
    }
    const copa = copaDecidida(ahora) && !copaDecidida(antes) && (hayJugada || hayCierre) ? copaDecidida(ahora) : null
    return { destellos, tiras: copa ? [] : tiras, copa, gwiCorre: hayJugada }
  } catch {
    return SIN_TRANSICION
  }
}
