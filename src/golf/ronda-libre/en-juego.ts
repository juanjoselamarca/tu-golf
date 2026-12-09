/**
 * Qué está "en juego" para el usuario — la franja «en juego · Seguir» de Mi Golf.
 * FUENTE ÚNICA (pura, sin I/O): la capa de datos junta los candidatos (rondas libres donde
 * juega o anota, sea o no el creador, y sus torneos) y esta función decide cuál mostrar.
 *
 * Reglas:
 *   - una ronda solo cuenta si su estado es `en_curso` (la borrada `no_existe`, la finalizada
 *     o la sin lectura no);
 *   - una ronda `en_curso` con fecha de hace más de DIAS_MAXIMOS_RONDA_EN_JUEGO días
 *     calendario de Chile es una ronda abandonada, no "en juego";
 *   - prioridad: la ronda que el usuario ANOTA > otra ronda en curso donde juega > torneo
 *     en curso (`estadoDelTorneo`). Entre rondas del mismo rango, la de fecha más reciente.
 */
import { RONDA_EN_CURSO } from './estado-ronda'
import { diasHastaFecha, type EstadoDelTorneo } from '@/golf/tournament-live-status'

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

export function elegirEnJuego(candidatos: readonly CandidatoEnJuego[], ahora: Date): CandidatoEnJuego | null {
  const vivos = candidatos.filter(c => sigueEnJuego(c, ahora))
  if (vivos.length === 0) return null
  const fecha = (c: CandidatoEnJuego) => (c.tipo === 'ronda' ? c.fecha ?? '' : '')
  return [...vivos].sort((a, b) => rango(a) - rango(b) || fecha(b).localeCompare(fecha(a)) || a.id.localeCompare(b.id))[0]
}
