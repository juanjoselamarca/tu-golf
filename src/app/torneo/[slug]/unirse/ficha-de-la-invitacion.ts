/**
 * Lo que dice la invitación pública (pantalla 5 del v4): la frase del formato y la tabla de clave y valor.
 * Pura: la vista solo la pinta. Un dato que el modelo no tiene no se inventa: la fila se omite.
 *  - Cuándo: la fecha (no hay hora de salida a nivel de torneo; las salidas son de los grupos).
 *  - Índice e Inscripción: no existen en el modelo (ni índice máximo ni fecha de cierre); nunca se muestran.
 */
import { clubVM, type ClubVM } from '@/lib/mi-golf/vm-comun'
import { fechaCorta } from '@/lib/fecha-chile'
import { FORMAT_META, formatLabel, sufijoDeModalidad, type FormatoJuego } from '@/golf/core/rules'
import { resolveFormatoJuego } from '@/golf/formats'
import type { JoinInfoTournament } from '@/lib/data/tournaments/joinFlow'
import type { CapacityInfo } from '@/lib/data/tournaments/enrollPlayer'
import type { DatosDeLaInvitacion } from '@/lib/data/tournaments/datos-de-la-invitacion-tipos'

export type FilaDeLaInvitacion =
  | { clave: 'Cuándo' | 'Dónde' | 'Formato' | 'Organiza'; tipo: 'texto'; valor: string }
  | { clave: 'Equipos'; tipo: 'equipos'; A: string; B: string }
  | { clave: 'Cupos'; tipo: 'cupos'; inscritos: number; maximo: number }

export interface FichaDeLaInvitacion {
  club: ClubVM | null
  frase: string | null
  filas: FilaDeLaInvitacion[]
}

/** «sáb 12 dic», o «sáb 12 dic al dom 13 dic» si el torneo dura más de un día. */
export function cuandoDelTorneo(inicio: string | null, fin: string | null): string | null {
  const desde = fechaCorta(inicio)
  if (!desde) return null
  const hasta = fin && fin !== inicio ? fechaCorta(fin) : null
  return hasta ? `${desde} al ${hasta}` : desde
}

/** «C.G. Los Leones · Front 9»: el nombre oficial del club (FedeGolf, sin recortar) y el recorrido si lo hay. */
export function dondeDelTorneo(club: ClubVM | null): string | null {
  if (!club?.nombre) return null
  return club.recorrido ? `${club.nombre} · ${club.recorrido}` : club.nombre
}

/** «Match Play · Neto»: el formato y, si se nombra, el modo (`sufijoDeModalidad`, la misma regla de la cabecera). */
export function formatoDelTorneo(formato: string, modo: string | null): string {
  const base = formatLabel(formato)
  const sufijo = sufijoDeModalidad(formato, modo)
  return sufijo && !base.endsWith(sufijo) ? `${base} · ${sufijo}` : base
}

/** La frase bajo el nombre: los equipos si es copa; si no, cómo se gana el formato (`FORMAT_META`). */
export function fraseDelFormato(formato: string, equipos: DatosDeLaInvitacion['equipos']): string | null {
  // «Team Sr.» ya trae su punto: no se duplica («Team Sr.. Cada…»).
  if (equipos) return `Dos equipos, ${equipos.A} y ${equipos.B}${equipos.B.endsWith('.') ? '' : '.'} Cada match suma puntos para su equipo.`
  const meta = FORMAT_META[formato as FormatoJuego]
  return meta ? `${meta.description}.` : null
}

export function fichaDeLaInvitacion(
  t: JoinInfoTournament,
  capacity: CapacityInfo | null,
  datos: DatosDeLaInvitacion,
): FichaDeLaInvitacion {
  const formato = resolveFormatoJuego(t)
  const cancha = t.courses?.nombre || t.course_name
  const club = cancha ? clubVM(cancha) : null
  const filas: FilaDeLaInvitacion[] = []
  const cuando = cuandoDelTorneo(t.date_start, t.date_end)
  if (cuando) filas.push({ clave: 'Cuándo', tipo: 'texto', valor: cuando })
  const donde = dondeDelTorneo(club)
  if (donde) filas.push({ clave: 'Dónde', tipo: 'texto', valor: donde })
  filas.push({ clave: 'Formato', tipo: 'texto', valor: formatoDelTorneo(formato, t.modo_juego) })
  if (datos.equipos) filas.push({ clave: 'Equipos', tipo: 'equipos', ...datos.equipos })
  if (datos.organizador) filas.push({ clave: 'Organiza', tipo: 'texto', valor: datos.organizador })
  if (capacity?.maxPlayers != null && capacity.maxPlayers > 0) {
    filas.push({ clave: 'Cupos', tipo: 'cupos', inscritos: capacity.approved, maximo: capacity.maxPlayers })
  }
  return { club, frase: fraseDelFormato(formato, datos.equipos), filas }
}
