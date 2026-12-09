/**
 * Textos de las pestañas Rondas y Torneos de Mi Golf a partir de sus view-models (`armarRondasVM`,
 * `armarTorneosVM`). Puras y sin golf propio: el cálculo ya viene hecho; aquí solo se decide cómo se dice.
 */
import type { FiltroDeRondas, FilaRondaVM, TorneoQueJuegoVM, TorneosVM } from './view-models'
import { formatDate } from '@/lib/format'
import { capitalizeFirst } from '@/lib/draft/field-labels'
import { formatoQueSeNombra } from '@/golf/core/rules'

// ─── Rondas ───────────────────────────────────────────────────────────────────

/** Nombre de cada filtro de la lista (los tres caben en 390 px con su área de toque de 44 px). */
export const NOMBRE_DEL_FILTRO: Record<FiltroDeRondas, string> = { todas: 'Todas', '18': '18 hoyos', '9': '9 hoyos' }

/** Un filtro sin rondas (las hay de otro largo): lo dice corto, sin afirmar que no tienes rondas. */
export function textoSinRondasDelFiltro(f: Exclude<FiltroDeRondas, 'todas'>): string {
  return `Sin rondas de ${NOMBRE_DEL_FILTRO[f]}`
}

/**
 * «Domingo 6, 18 hoyos» o «Sábado 12, 18 hoyos, Scramble»: la fila va bajo la cabecera de su mes (sin hoyos conocidos,
 * solo el día). El formato, como en la tarjeta del historial (`formatoQueSeNombra`: stroke play no se dice).
 */
export function detalleDeFilaDeRonda(f: Pick<FilaRondaVM, 'fecha' | 'hoyos' | 'formatoJuego' | 'modoJuego'>): string {
  return [
    capitalizeFirst(formatDate(f.fecha, 'semana-dia')),
    f.hoyos ? `${f.hoyos} hoyos` : null,
    formatoQueSeNombra(f.formatoJuego, f.modoJuego),
  ].filter(Boolean).join(', ')
}

/**
 * Bajo el gross de la fila: en bola compartida (scramble, foursome…) el total es del equipo, no tuyo, y se dice. El
 * resto lleva solo el número, como la tarjeta del historial (match play incluido: sin vs par).
 */
export function notaDelGross(f: Pick<FilaRondaVM, 'fueraDePromedios'>): string | null {
  return f.fueraDePromedios === 'bola_compartida' ? 'Equipo' : null
}

// ─── Torneos ──────────────────────────────────────────────────────────────────

/** Inscripción aún no aprobada (`players.status`): lo que ve el jugador en vez del estado del torneo. */
const INSCRIPCION_SIN_APROBAR: Record<string, string> = { pending: 'Por aprobar', waitlist: 'En espera' }

/**
 * La columna derecha de una fila de «Juegas»: «Mañana» / «En 3 días» / «En vivo» destacados (lo que apura); si la
 * inscripción no está aprobada, eso; si no, el estado del torneo para el jugador (`badgeDelTorneo`).
 */
export function estadoEnJuegas(t: Pick<TorneoQueJuegoVM, 'miInscripcion' | 'estadoDelTorneo' | 'etiquetaDias' | 'etiqueta'>): { texto: string; destacado: boolean } {
  const sinAprobar = t.miInscripcion ? INSCRIPCION_SIN_APROBAR[t.miInscripcion] : undefined
  if (sinAprobar) return { texto: sinAprobar, destacado: false }
  if (t.estadoDelTorneo === 'en_curso') return { texto: t.etiqueta, destacado: true }
  if (t.estadoDelTorneo === 'por_jugar' && t.etiquetaDias) return { texto: t.etiquetaDias, destacado: true }
  return { texto: t.etiqueta, destacado: false }
}

/** «inscrito» / «inscritos», bajo la cifra. */
export const rotuloDeInscritos = (n: number): string => (n === 1 ? 'inscrito' : 'inscritos')

/** Alguna de las tres listas de Torneos no cargó: la pestaña pone un único «Reintentar» arriba. */
export function torneosConErrores(vm: TorneosVM): boolean {
  return [vm.juegas, vm.organizas, vm.terminados].some((b) => b.estado === 'error')
}
