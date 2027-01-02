/**
 * FUENTE ÚNICA de la forma de una ronda libre: cuántos hoyos se juegan y en
 * cuál se empieza.
 *
 * Tres caminos que antes vivían inline en el asistente de creación y en su
 * resumen de confirmación, con la posibilidad real de contestar distinto:
 *
 *  1. Multi-recorrido (canchas 27/36h): los hoyos los define la SUMA de los
 *     recorridos elegidos. El botón 18/9 dice cuántos nueves se eligen
 *     (`recorridosDeLaRonda`), pero el número sale de los recorridos.
 *  2. Media ronda en cancha simple: 9 hoyos, y el front/back decide si se
 *     arranca en el 1 o en el 10.
 *  3. Ronda completa: 18 hoyos, y sólo una partida shotgun mueve el hoyo de
 *     inicio.
 *
 * El hoyo de inicio es dato de scoring, no cosmética: `hoyosDeLaVuelta` lo usa
 * para saber QUÉ hoyos entran en la tarjeta. Un back-9 que arranque en el 1
 * puntúa contra el par equivocado.
 */

import type { CourseLoop } from '@/lib/data/ronda-libre-nueva'
import { primerHoyoDeLaMitad, type MitadDeLaCancha } from '@/golf/core/hoyos-jugados'

/** Mitad de la cancha que se juega cuando la ronda es de 9 hoyos. */
export type MitadDeCancha = MitadDeLaCancha

export interface EleccionDeRonda {
  /** Recorridos que ofrece la cancha. Menos de 2 ⇒ cancha simple. */
  loops: CourseLoop[]
  /** Recorridos elegidos por el usuario (sólo aplica a multi-recorrido). */
  loopsElegidos: string[]
  /** Botón 18 / 9 hoyos. En multi-recorrido dice cuántos nueves se eligen (`recorridosDeLaRonda`). */
  hoyosElegidos: 9 | 18
  /** Front 9 o Back 9. Sólo aplica cuando `hoyosElegidos` es 9. */
  mitad: MitadDeCancha
  /** Partida shotgun: cada grupo arranca en un hoyo distinto. */
  shotgun: boolean
  /** Hoyo elegido para el shotgun. Se ignora si `shotgun` es false. */
  hoyoShotgun: number
}

export interface FormaDeLaRonda {
  holes: number
  hoyoInicio: number
  esMultiRecorrido: boolean
}

/** Hoyo en el que arranca el back 9. */
export const PRIMER_HOYO_DEL_BACK_9 = primerHoyoDeLaMitad('back')

/** Hoyos que aporta un recorrido cuando la fila no dice cuántos tiene. */
const HOYOS_POR_RECORRIDO_FALLBACK = 9

/**
 * Una cancha ofrece elegir recorrido sólo si publica dos o más. Fuente única
 * del predicado: la UI lo usa para decidir qué selector mostrar y el submit lo
 * usa para decidir de dónde salen los hoyos. Con dos lecturas distintas, una
 * cancha de 27 podía mostrar el selector de 18/9 y guardar la suma de loops.
 */
export function esMultiRecorrido(loops: CourseLoop[]): boolean {
  return loops.length >= 2
}

/** Resuelve hoyos y hoyo de inicio a partir de lo que el usuario eligió. */
export function formaDeLaRonda(eleccion: EleccionDeRonda): FormaDeLaRonda {
  const multi = esMultiRecorrido(eleccion.loops)

  if (multi) {
    const holes = eleccion.loopsElegidos.length > 0
      ? eleccion.loopsElegidos.reduce(
          (suma, nombre) =>
            suma + (eleccion.loops.find(l => l.recorrido === nombre)?.holes ?? HOYOS_POR_RECORRIDO_FALLBACK),
          0,
        )
      : eleccion.hoyosElegidos
    return { holes, hoyoInicio: hoyoDeShotgun(eleccion), esMultiRecorrido: true }
  }

  if (eleccion.hoyosElegidos === 9) {
    // El shotgun no aplica en media ronda: el front/back YA define el arranque.
    // La UI lo apaga al elegir 9; acá se garantiza aunque llegue en true.
    return {
      holes: 9,
      hoyoInicio: primerHoyoDeLaMitad(eleccion.mitad),
      esMultiRecorrido: false,
    }
  }

  return { holes: 18, hoyoInicio: hoyoDeShotgun(eleccion), esMultiRecorrido: false }
}

/** Lo que contesta la API a una media ronda que no sale ni del 1 ni del 10. */
export const MENSAJE_SALIDA_DE_MEDIA_RONDA = 'Una ronda de 9 hoyos sale del hoyo 1 (ida) o del 10 (vuelta).'

/**
 * ¿La salida de una ronda guardada es una que `formaDeLaRonda` puede producir? Una media ronda en cancha simple sale
 * del 1 o del 10 (la UI no ofrece shotgun ahí): otra salida jugaría 9 hoyos que cruzan de nueve, sin rating de 9 que
 * los mida. Con recorridos (multi-recorrido) el shotgun sí aplica y no se restringe.
 */
export function salidaValidaDeLaRonda(holes: number, hoyoInicio: number, recorridos?: readonly string[] | null): boolean {
  if (holes !== 9 || (recorridos?.length ?? 0) > 0) return true
  return hoyoInicio === 1 || hoyoInicio === PRIMER_HOYO_DEL_BACK_9
}

/**
 * Cancha de 27 o 36: cuántos nueves se juegan según el botón 18 / 9 (dos o uno). Los recorridos son nueves; una
 * cancha con dos de 18 son dos canchas y se eligen al buscar el club.
 */
export function nuevesDeLaRonda(hoyosElegidos: 9 | 18): 1 | 2 {
  return hoyosElegidos === 9 ? 1 : 2
}

/**
 * Los recorridos que se juegan, EN ORDEN (el primero es el 1 al 9: decide la tarjeta y los SI). Lo elegido se corta
 * al botón 18 / 9: con 9 queda el primero, aunque la cancha haya precargado dos. Cancha simple: ninguno.
 */
export function recorridosDeLaRonda(loops: CourseLoop[], elegidos: readonly string[], hoyosElegidos: 9 | 18): string[] {
  if (!esMultiRecorrido(loops)) return []
  const validos = elegidos.filter((r, i) => loops.some(l => l.recorrido === r) && elegidos.indexOf(r) === i)
  return validos.slice(0, nuevesDeLaRonda(hoyosElegidos))
}

/** Cuántos nueves faltan por elegir (0 = la ronda está completa). La ronda no se crea con uno pendiente. */
export function nuevesQueFaltan(loops: CourseLoop[], elegidos: readonly string[], hoyosElegidos: 9 | 18): number {
  if (!esMultiRecorrido(loops)) return 0
  return nuevesDeLaRonda(hoyosElegidos) - recorridosDeLaRonda(loops, elegidos, hoyosElegidos).length
}

/**
 * Tocar un nueve. Con 9 hoyos, es ese. Con 18 se tocan en el orden en que se juegan: tocar uno elegido lo saca, uno
 * nuevo se suma al final y, si ya había dos, reemplaza al segundo.
 */
export function tocarNueve(elegidos: readonly string[], nueve: string, hoyosElegidos: 9 | 18): string[] {
  if (hoyosElegidos === 9) return [nueve]
  const actuales = elegidos.slice(0, 2)
  if (actuales.includes(nueve)) return actuales.filter(r => r !== nueve)
  return actuales.length < 2 ? [...actuales, nueve] : [actuales[0], nueve]
}

/**
 * Pasar de 9 a 18 en una cancha de recorridos: el nueve elegido queda primero y se suma el siguiente del catálogo,
 * para que la ronda siga lista sin un toque más. De 18 a 9 no hace falta: `recorridosDeLaRonda` deja el primero.
 */
export function completarNueves(loops: CourseLoop[], elegidos: readonly string[]): string[] {
  const actuales = recorridosDeLaRonda(loops, elegidos, 18)
  if (actuales.length >= 2) return actuales
  const otros = loops.map(l => l.recorrido).filter(r => !actuales.includes(r))
  return [...actuales, ...otros].slice(0, 2)
}

/** Un nueve de la ronda: qué hoyos son y, en una cancha de recorridos, cuál. */
export interface TramoDeLaRonda {
  recorrido: string | null
  desde: number
  hasta: number
}

/**
 * La ronda por nueves, en el orden en que se juegan: «Sur, 1 al 9» y «Norte, 10 al 18». En una cancha simple (o
 * mientras no hay nueves elegidos), los `holes` de la ronda de a nueve, sin nombre.
 */
export function tramosDeLaRonda(loops: CourseLoop[], elegidos: readonly string[], holes: number): TramoDeLaRonda[] {
  const largos = elegidos.length > 0
    ? elegidos.map(r => ({ recorrido: r, hoyos: loops.find(l => l.recorrido === r)?.holes ?? HOYOS_POR_RECORRIDO_FALLBACK }))
    : Array.from({ length: Math.ceil(holes / 9) }, (_, i) => ({ recorrido: null, hoyos: Math.min(9, holes - i * 9) }))
  let hasta = 0
  return largos.map(({ recorrido, hoyos }) => {
    const desde = hasta + 1
    hasta += hoyos
    return { recorrido, desde, hasta }
  })
}

/** «1 al 9», «10 al 18». */
export const rotuloDelTramo = ({ desde, hasta }: Pick<TramoDeLaRonda, 'desde' | 'hasta'>): string => `${desde} al ${hasta}`

function hoyoDeShotgun(eleccion: EleccionDeRonda): number {
  return eleccion.shotgun ? eleccion.hoyoShotgun : 1
}
