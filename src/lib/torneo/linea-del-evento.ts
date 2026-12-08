// «Los Leones · jueves 10 dic»: la línea bajo el nombre del evento. Fuente única de la portada (/evento/[slug]) y de su
// imagen para WhatsApp (opengraph-image), para que la vista previa diga lo mismo que la página.
import { formatDate } from '@/lib/format'
import { cleanCourseName } from '@/components/course-selector/nombre-cancha'
import { mismaFechaDeInicio } from '@/golf/torneo/dos-formatos'
import { canchaDelTorneo, type EventoDosFormatos } from '@/lib/data/torneos-dos-formatos'

export interface LineaDelEvento {
  /** «Los Leones» (la limpieza del selector de canchas), o null. */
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
  return { cancha: nombreCancha ? cleanCourseName(nombreCancha).displayName : null, fecha, mismaFecha }
}

/** «cancha · fecha», sin las partes que no hay. */
export function textoDeLaLinea(linea: LineaDelEvento): string {
  return [linea.cancha, linea.fecha].filter(Boolean).join(' · ')
}
