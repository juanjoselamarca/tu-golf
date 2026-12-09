/**
 * Qué está "en juego" para el usuario — la franja «en juego · Ir» de Mi Golf.
 * FUENTE ÚNICA (pura, sin I/O): la capa de datos junta los candidatos (rondas libres donde
 * juega o anota, sea o no el creador, y sus torneos) y esta función decide cuál mostrar.
 *
 * Reglas:
 *   - una ronda solo cuenta si su estado es `en_curso` (la borrada `no_existe`, la finalizada
 *     o la sin lectura no);
 *   - una ronda `en_curso` con fecha de hace más de DIAS_MAXIMOS_RONDA_EN_JUEGO días
 *     calendario de Chile es una ronda abandonada, no "en juego";
 *   - primero la fecha más reciente: la tarjeta de ayer que nadie cerró nunca le gana a lo de
 *     hoy (revisión del PR #1066). Un torneo en curso se juega hoy (fecha = hoy en Chile); una
 *     ronda sin fecha cuenta por su estado, como de hoy; una fecha FUTURA cuenta como hoy (la
 *     ronda de mañana no le gana a la que se anota hoy) y, empatadas, la de hoy va primero;
 *   - el mismo día: la ronda que el usuario ANOTA > otra ronda en curso donde juega > torneo
 *     en curso (`estadoDelTorneo`); después el id (estable).
 */
import { RONDA_EN_CURSO } from './estado-ronda'
import { diasHastaFecha, fechaHoyChile, type EstadoDelTorneo } from '@/golf/tournament-live-status'

/** Una ronda en curso con fecha de hace más días que esto no se ofrece como "en juego". */
export const DIAS_MAXIMOS_RONDA_EN_JUEGO = 1

export type CandidatoEnJuego =
  | {
      tipo: 'ronda'
      id: string
      codigo: string
      courseName: string
      /** `ronda_libre.estado` leído; null = no se pudo leer. */
      estado: string | null
      /** Fecha de la ronda (YYYY-MM-DD) o null si la base no la trae. */
      fecha: string | null
      /** true si el usuario es quien anota esta tarjeta. */
      anoto: boolean
    }
  | {
      tipo: 'torneo'
      id: string
      slug: string
      nombre: string
      /** Estado según `estadoDelTorneo` (la fuente única). */
      estado: EstadoDelTorneo
    }

function rango(c: CandidatoEnJuego): number {
  if (c.tipo === 'torneo') return 2
  return c.anoto ? 0 : 1
}

function sigueEnJuego(c: CandidatoEnJuego, ahora: Date): boolean {
  if (c.tipo === 'torneo') return c.estado === 'en_curso'
  if (c.estado !== RONDA_EN_CURSO) return false
  const dias = diasHastaFecha(c.fecha, ahora)
  // Sin fecha no se puede juzgar la antigüedad: el estado en_curso manda.
  return dias == null || dias >= -DIAS_MAXIMOS_RONDA_EN_JUEGO
}

/**
 * La fecha con que una ronda compite por estar "en juego" (YYYY-MM-DD): la suya, pero una futura cuenta como hoy en
 * Chile (la API acepta crear rondas con fecha de mañana) y una sin fecha también cuenta como hoy.
 */
export function fechaEfectivaEnJuego(fecha: string | null, ahora: Date): string {
  const hoy = fechaHoyChile(ahora)
  const f = fecha ? fecha.slice(0, 10) : hoy
  return f > hoy ? hoy : f
}

export function elegirEnJuego(candidatos: readonly CandidatoEnJuego[], ahora: Date): CandidatoEnJuego | null {
  const vivos = candidatos.filter(c => sigueEnJuego(c, ahora))
  if (vivos.length === 0) return null
  const hoy = fechaHoyChile(ahora)
  const fecha = (c: CandidatoEnJuego) => (c.tipo === 'ronda' && c.fecha ? c.fecha.slice(0, 10) : hoy)
  // Una fecha futura (la API acepta crear rondas con fecha de mañana) cuenta como hoy: si no,
  // la ronda de mañana le ganaría a la tarjeta que el usuario está anotando ahora.
  const efectiva = (c: CandidatoEnJuego) => (c.tipo === 'ronda' ? fechaEfectivaEnJuego(c.fecha, ahora) : hoy)
  return [...vivos].sort(
    (a, b) =>
      efectiva(b).localeCompare(efectiva(a)) ||
      // Lo que se juega HOY antes que lo agendado para mañana (aunque esa la anote o sea una ronda): un torneo en curso
      // hoy no se pierde detrás de la timba de mañana.
      fecha(a).localeCompare(fecha(b)) ||
      rango(a) - rango(b) ||
      a.id.localeCompare(b.id),
  )[0]
}
