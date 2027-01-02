// El torneo de muestra de la portada: a quien entra le queda el 18 de la «Copa de Verano». Puro (sin React ni DOM).
// Los jugadores son inventados; la cancha (par, índice de dificultad y yardas de las azules) es la tarjeta del C.G. Los
// Leones. Las posiciones y los empates salen del motor, como en un torneo de verdad.
import type { HoyoDeLaTarjeta, LivePlayer } from '@/app/torneo/[slug]/en-vivo/types'
import type { TarjetasDelEnVivo } from '@/app/torneo/[slug]/en-vivo/formats/tarjeta-en-vivo'
import { esPrimerLugar, etiquetasDePosicion, lugarConOrdinal, lugarDeEtiqueta } from '@/golf/core/posiciones'
import { TITULO_FINAL, type ImagenDelResultado } from '@/golf/share/imagen-del-resultado'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { getChipLabel } from '@/lib/ronda/helpers'
import { HOME } from '@/content/home'

const D = HOME.demo

const PARES = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 4, 3, 4, 4, 5, 5]
const SI = [13, 5, 15, 3, 1, 17, 7, 11, 9, 14, 16, 6, 2, 18, 12, 4, 8, 10]
const YARDAS = [369, 409, 189, 540, 408, 181, 403, 407, 545, 337, 190, 378, 438, 165, 395, 433, 529, 511]

export type HoyoDeLaDemo = HoyoDeLaTarjeta & { yardaje: number }
export const HOYOS: HoyoDeLaDemo[] = PARES.map((par, i) => ({ numero: i + 1, par, stroke_index: SI[i], yardaje: YARDAS[i] }))
export const NUMEROS: readonly number[] = HOYOS.map((h) => h.numero)
export const PAR_POR_HOYO: Record<number, number> = Object.fromEntries(HOYOS.map((h) => [h.numero, h.par]))
/** El hoyo que queda por jugar. */
export const ULTIMO = 18

/** Hoyo → golpes. */
export type Golpes = Record<number, number>

export const TU = 'tu'
const TIGER = 'tiger'
const JUGADORES: Record<string, { nombre: string; hcp: number; golpes: readonly number[] }> = {
  // Sin el 18: lo anota quien entra.
  [TU]: { nombre: D.tu, hcp: 8, golpes: [4, 5, 3, 6, 5, 2, 4, 5, 5, 4, 3, 5, 5, 3, 3, 5, 5] },
  [TIGER]: { nombre: 'Tiger Muñoz', hcp: 6, golpes: [4, 5, 3, 4, 5, 3, 4, 5, 4, 4, 3, 5, 5, 3, 4, 5, 5, 4] },
  bryson: { nombre: 'Bryson Soto', hcp: 21, golpes: [5, 6, 4, 6, 6, 3, 5, 5, 6, 5, 4, 5, 6, 3, 5, 5, 6, 6] },
  phil: { nombre: 'Phil Rojas', hcp: 13, golpes: [5, 5, 3, 6, 5, 3, 4, 5, 6, 4, 4, 5, 6, 3, 4, 5, 6, 6] },
}
export const MI_HCP = JUGADORES[TU].hcp

const porHoyo = (golpes: readonly number[]): Golpes => Object.fromEntries(golpes.map((g, i) => [i + 1, g]))
const suma = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0)

/** Mi tarjeta: los 17 jugados más lo que se anote o corrija en la demo. */
export const misGolpes = (anotados: Golpes): Golpes => ({ ...porHoyo(JUGADORES[TU].golpes), ...anotados })

/** Golpes, par de lo jugado y a cuánto va en neto. El hándicap se descuenta entero, como el Stroke Play Neto de la app. */
export function cuenta(golpes: Golpes, hcp: number) {
  const gross = suma(Object.values(golpes))
  const neto = gross - hcp
  return { gross, neto, vsPar: neto - suma(Object.keys(golpes).map((h) => PAR_POR_HOYO[Number(h)])), jugados: Object.keys(golpes).length }
}

/** `tigerEnEl18`: Tiger juega en el grupo de adelante; antes de que termine, también le falta el 18. */
export function tabla(mios: Golpes, tigerEnEl18: boolean): LivePlayer[] {
  return Object.entries(JUGADORES).map(([id, j]): LivePlayer => {
    const golpes = id === TU ? mios : porHoyo(id === TIGER && !tigerEnEl18 ? j.golpes.slice(0, ULTIMO - 1) : j.golpes)
    const c = cuenta(golpes, j.hcp)
    return {
      id, name: j.nombre, handicap_index: j.hcp, tarjeta: { hcp: j.hcp, ronda: 1 },
      scores_per_hole: NUMEROS.map((h) => golpes[h] ?? 0),
      gross_total: c.gross, net_total: c.neto, vs_par: c.vsPar, thru: c.jugados,
    }
    // Empatados, quien entra va primero en la lista; la etiqueta igual dice «T».
  }).sort((a, b) => a.vs_par - b.vs_par || Number(b.id === TU) - Number(a.id === TU))
}

/** «1», «T2»…, en el orden de `filas`. */
export const posiciones = (filas: readonly LivePlayer[]) => etiquetasDePosicion(filas, (a, b) => a.vs_par === b.vs_par) as string[]

export const TARJETAS: TarjetasDelEnVivo = { hoyos: { base: HOYOS }, formato: 'stroke_play', modo: 'neto', totalRondas: 1 }

/** Cómo termina quien entra con esa tarjeta. Un 18 sin anotar cuenta como par. */
function miFinal(golpes: Golpes) {
  const filas = tabla({ [ULTIMO]: PAR_POR_HOYO[ULTIMO], ...golpes }, true)
  const puesto = posiciones(filas)[filas.findIndex((f) => f.id === TU)]
  return { puesto, empata: puesto.startsWith('T'), gana: esPrimerLugar(puesto), lugar: lugarDeEtiqueta(puesto) }
}

/** «Birdie», «Doble», «+3»: el rótulo del anotador sin repetir la cuenta. */
const nombreDelScore = (golpes: number) => getChipLabel(golpes, PAR_POR_HOYO[ULTIMO]).replace(/\s+[+−]\d+$/, '')

export type Pantalla = 'tabla' | 'anotar' | 'imagen'

/** El renglón sobre el teléfono: qué está pasando y qué se juega. */
export function voz({ pantalla, hoyo, anotados, tigerTermino, cerrada }: {
  pantalla: Pantalla; hoyo: number; anotados: Golpes; tigerTermino: boolean; cerrada: boolean
}): string {
  const v = D.voz
  const mios = misGolpes(anotados)
  if (pantalla === 'anotar') {
    const { par, yardaje } = HOYOS[hoyo - 1]
    if (mios[hoyo] == null) {
      const birdie = miFinal({ ...mios, [ULTIMO]: PAR_POR_HOYO[ULTIMO] - 1 })
      return `Par ${par} de ${yardaje} yardas.${birdie.gana && !birdie.empata ? ` ${v.conBirdieGanas}` : ''}`
    }
    if (mios[ULTIMO] == null) return v.faltaEl18
    const f = miFinal(mios)
    const remate = f.gana ? (f.empata ? v.empatasPrimero : v.ganas) : `${f.empata ? v.empatasEl : v.quedasEn} ${f.lugar}° lugar.`
    return `${nombreDelScore(mios[ULTIMO])} ${v.enEl18}: ${remate}`
  }
  const f = miFinal(mios)
  if (pantalla === 'imagen') return f.gana ? (f.empata ? v.imagenEmpate : v.imagenGana) : v.imagenPierde
  if (!cerrada) return mios[ULTIMO] != null ? v.anotado : tigerTermino ? v.teAlcanzo : v.vasPrimero
  if (f.gana && f.empata) return v.empataste // una línea en el celular: dos empujan el teléfono
  return `${f.gana ? v.ganaste : `${v.quedaste} ${lugarConOrdinal(f.puesto)}.`} ${v.abreTarjetas}`
}

export const COLUMNAS = ['HCP', 'Gross', 'Neto']

/** Lo que dice la imagen para compartir: los mismos números de la tabla. */
export function imagenDelResultado(mios: Golpes): ImagenDelResultado {
  const filas = tabla(mios, true)
  const puestos = posiciones(filas)
  return {
    club: D.club, fecha: D.fecha, titulo: TITULO_FINAL, subtitulo: null, columnas: COLUMNAS, tarjeta: null,
    filas: filas.map((p, i) => ({
      id: p.id, posicion: puestos[i], nombres: [p.name], detalle: null, corto: p.name,
      valores: [formatearHandicap(p.tarjeta!.hcp), String(p.gross_total), String(p.net_total)], gana: esPrimerLugar(puestos[i]),
    })),
  }
}
