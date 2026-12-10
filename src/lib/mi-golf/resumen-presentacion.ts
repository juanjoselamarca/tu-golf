/**
 * Textos y rutas del Resumen de Mi Golf a partir de sus view-models (`armarResumenVM`).
 * Puras y sin golf propio: el cálculo ya viene hecho; aquí solo se decide cómo se dice.
 */
import { formatearHandicap } from '@/golf/handicap-index-range'
import type { EnJuegoVM, ResumenVM, UltimaRondaModelo } from './view-models'
import type { Nivel } from '@/golf/stats/categoria'
import { formatLabel, formatOverUnder } from '@/golf/core/rules'
import { formatDate } from '@/lib/format'
import { rutaDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { rutaDeLaPortadaParaRevisar, rutaEnVivoDelTorneo } from '@/golf/torneo/entrada-del-evento'

type EnJuegoOk = Extract<EnJuegoVM, { estado: 'ok' }>

/**
 * «Ir» de la franja en juego (decisión de Juanjo 9-dic), según el rol: quien anota va a su scorer (el de grupo,
 * o `/score` si anota su fila en una ronda libre común); quien no, a la vista de espectador — la de la ronda
 * (`/ronda-libre/<código>`, la página en vivo de la ronda) o el en vivo del torneo (`rutaEnVivoDelTorneo`). Quien anota
 * en dos torneos del mismo evento y no se sabe cuál le toca, a la portada del evento a elegir (la misma ruta que
 * «Elegir qué anotar» del en vivo: `rutaDeLaPortadaParaRevisar`).
 */
export function rutaDeEnJuego(e: EnJuegoOk): string {
  if (e.tipo === 'evento') return rutaDeLaPortadaParaRevisar(e.slug)
  if (e.tipo === 'torneo') {
    if (e.tarjetaQueAnoto) return rutaDeLaTarjeta(e.tarjetaQueAnoto)
    if (e.tarjetaDeSuFila) return `/ronda-libre/${encodeURIComponent(e.tarjetaDeSuFila)}/score`
    return rutaEnVivoDelTorneo(e.slug)
  }
  if (e.anoto) return rutaDeLaTarjeta(e.codigo)
  const ronda = `/ronda-libre/${encodeURIComponent(e.codigo)}`
  return e.anotaSuFila ? `${ronda}/score` : ronda
}

export function textosDeEnJuego(e: EnJuegoOk): { titulo: string; detalle: string } {
  if (e.tipo === 'torneo' || e.tipo === 'evento') return { titulo: 'Torneo en juego', detalle: e.nombre }
  const titulo = e.formatoJuego ? `${formatLabel(e.formatoJuego)} en juego` : 'Ronda en juego'
  const detalle = [e.club.nombre, e.holes === 9 || e.holes === 18 ? `${e.holes} hoyos` : null].filter(Boolean).join(', ')
  return { titulo, detalle }
}

/** Un número de golpes o de índice a la décima («5.5», «7.0»). */
const decima = (n: number) => n.toFixed(1)

export interface BandaDeCategoria {
  /** Cuánto de la banda ya se recorrió hacia la categoría mejor (0..1). */
  relleno: number
  /** Extremo izquierdo: la categoría peor y su límite («Intermedio 10»); null en Novato. */
  izquierda: string | null
  /** Extremo derecho: la categoría mejor y su límite («Scratch 3»); null en Scratch. */
  derecha: string | null
  /** «5.5 golpes para Scratch» o, en la categoría más alta, «La categoría más alta». */
  golpes: string
}

export function bandaDeCategoria(nivel: Nivel): BandaDeCategoria {
  const relleno = Math.min(1, Math.max(0, nivel.posicion_en_banda))
  return {
    relleno,
    izquierda: nivel.nombre_anterior ? `${nivel.nombre_anterior} ${formatearHandicap(nivel.indice_max)}` : null,
    derecha: nivel.nombre_siguiente ? `${nivel.nombre_siguiente} ${formatearHandicap(nivel.indice_min)}` : null,
    golpes:
      nivel.nombre_siguiente && nivel.golpes_hasta_siguiente != null
        ? `${decima(nivel.golpes_hasta_siguiente)} golpes para ${nivel.nombre_siguiente}`
        : 'La categoría más alta',
  }
}

/** «Sur - Norte, tee rojo, domingo 6 dic» (+ «9 hoyos» si es de nueve). */
export function detalleDeRonda(r: Pick<UltimaRondaModelo, 'club' | 'tee' | 'fecha' | 'hoyos'>): string {
  return [
    r.club.recorrido,
    r.tee ? `tee ${r.tee.toLowerCase()}` : null,
    r.hoyos === 9 ? '9 hoyos' : null,
    formatDate(r.fecha, 'dia-semana'),
  ].filter(Boolean).join(', ')
}

/** «+17», «E», «-2»; null si la ronda no tiene vs par (scramble, match play, parcial). */
export const textoVsPar = (vsPar: number | null): string | null => (vsPar == null ? null : formatOverUnder(vsPar))

/** Un diferencial a la décima («14.2»). */
export const diferencialALaDecima = (diferencial: number): string => decima(diferencial)

/** Pie de la última ronda: su diferencial, o por qué no lo tiene. */
export function textoDelDiferencial(diferencial: number | null): string {
  return diferencial == null ? 'No cuenta para tu índice' : `Diferencial ${decima(diferencial)}`
}

/** «C.G. Los Leones, jueves 10 dic» (sin club, solo la fecha; sin fecha, solo el club). */
export function lugarYFecha(club: { nombre: string } | null, fecha: string | null): string {
  return [club?.nombre ?? null, fecha ? formatDate(fecha, 'dia-semana') : null].filter(Boolean).join(', ')
}

/**
 * ¿Algún bloque del Resumen no se pudo leer? Entonces la pantalla ofrece UN «Reintentar»
 * (cada bloque solo dice qué no cargó). Cuenta también las tarjetas FedeGolf caídas con el vínculo leído: su
 * «No cargó» necesita el mismo «Reintentar».
 */
export function resumenConErrores(vm: ResumenVM): boolean {
  const bloques = [
    vm.enJuego, vm.indices.golfers, vm.indices.fedegolf, vm.categoria, vm.grafico,
    vm.tendencia, vm.ultimaRonda, vm.fedegolf, vm.proximoTorneo,
  ]
  if (vm.fedegolf.estado === 'ok' && vm.fedegolf.tarjetas.estado === 'error') return true
  return bloques.some((b) => b.estado === 'error')
}
