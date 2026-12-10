// «Jueves 10 dic · C.G. Los Leones»: la línea bajo el nombre del evento. Fuente única de la portada (/evento/[slug]), del
// panel del organizador, de la cabecera del en vivo y de la imagen para WhatsApp (opengraph-image): todos dicen lo mismo.
import { formatDate } from '@/lib/format'
import { cleanCourseName } from '@/components/course-selector/nombre-cancha'
import { mismaFechaDeInicio } from '@/golf/torneo/dos-formatos'
import { canchaDelTorneo, type EventoDosFormatos } from '@/lib/data/torneos-dos-formatos'

export interface LineaDelEvento {
  /** «C.G. Los Leones»: el club como lo publica FedeGolf, entero; sin club, la cancha limpia. O null. */
  cancha: string | null
  /** «jueves 10 dic» si los dos torneos empiezan el mismo día; con fechas distintas, null (cada torneo lleva la suya). */
  fecha: string | null
  /** Los dos torneos empiezan el mismo día. */
  mismaFecha: boolean
}

export function lineaDelEvento(evento: Pick<EventoDosFormatos, 'primero' | 'segundo'>): LineaDelEvento {
  const mismaFecha = mismaFechaDeInicio(evento.primero.date_start, evento.segundo.date_start)
  const fecha = mismaFecha && evento.primero.date_start ? formatDate(evento.primero.date_start, 'dia-semana') : null
  const nombreCancha = canchaDelTorneo(evento.primero)
  return { cancha: clubOficial(nombreCancha), fecha, mismaFecha }
}

/** El club como lo publica FedeGolf, nunca recortado («C.G. Los Leones»); si la cancha no trae club, su nombre limpio. */
export function clubOficial(nombreDeLaCancha: string | null | undefined): string | null {
  if (!nombreDeLaCancha) return null
  const c = cleanCourseName(nombreDeLaCancha)
  return c.clubName || c.displayName || null
}

/** «Jueves 10 dic · C.G. Los Leones · …»: día primero, después el club y lo que siga; sin las partes que no hay, con
 *  mayúscula inicial. */
export function unirLineaDelEvento(partes: ReadonlyArray<string | null | undefined>): string {
  const texto = partes.filter(Boolean).join(' · ')
  return texto ? texto.charAt(0).toLocaleUpperCase('es-CL') + texto.slice(1) : ''
}

/** La línea de la portada: «día · club». */
export function textoDeLaLinea(linea: LineaDelEvento): string {
  return unirLineaDelEvento([linea.fecha, linea.cancha])
}
