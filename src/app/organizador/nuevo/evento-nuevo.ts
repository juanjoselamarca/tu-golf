// «Evento de dos formatos» desde Nuevo torneo (Juanjo 5-dic, LB Open): el organizador pone el nombre del evento, crea
// el primer torneo con el editor de siempre, después el segundo (puede partir en blanco con la cancha, la fecha y los
// hoyos del primero: el formato, los equipos y las categorías son de cada torneo) y al crear el segundo quedan vinculados solos, el primero arriba en la portada. El paso vive en la URL
// para que una recarga no lo pierda. Reglas puras; el cableado está en el editor y sus hooks.

import { etiquetaDeLosHoyos, nombreDelEventoValido } from '@/golf/torneo/dos-formatos'
import { PARAM_NOMBRE_DEL_EVENTO } from '@/lib/dos-formatos-cliente'
import type { PrimerTorneoDelEvento } from '@/lib/data/nuevo-torneo'
import type { TournamentConfig } from '@/lib/draft/types'

export type { PrimerTorneoDelEvento }

export type EventoNuevo =
  | { paso: 'primero'; nombre: string }
  | { paso: 'segundo'; nombre: string; primero: PrimerTorneoDelEvento }

export const PARAM_EVENTO = PARAM_NOMBRE_DEL_EVENTO
export const PARAM_EVENTO_CON = 'eventoCon'

/**
 * El nombre del evento, recortado, para guardarlo (lo escrito en «Nombre del evento» o lo que llega en la URL); null si
 * no sirve (vacío o más largo que lo que acepta la base). Mismo criterio que la tarjeta del panel.
 */
export function nombreDelEvento(valor: string | undefined | null): string | null {
  if (typeof valor !== 'string') return null
  const n = valor.trim()
  return nombreDelEventoValido(n) ? n : null
}

/** Los parámetros del evento para la URL del editor (`&evento=…&eventoCon=…`), o '' fuera de un evento. */
export function parametrosDelEvento(evento: EventoNuevo | null): string {
  if (!evento) return ''
  const p = new URLSearchParams({ [PARAM_EVENTO]: evento.nombre })
  if (evento.paso === 'segundo') p.set(PARAM_EVENTO_CON, evento.primero.slug)
  return `&${p.toString()}`
}

/** El editor arrancando el primer torneo del evento. */
export function rutaDelPrimerTorneo(nombre: string): string {
  return `/organizador/nuevo?${new URLSearchParams({ [PARAM_EVENTO]: nombre }).toString()}`
}

/** El editor arrancando el segundo torneo, que se juega junto al primero (`slugDelPrimero`). */
export function rutaDelSegundoTorneo(nombre: string, slugDelPrimero: string): string {
  return `/organizador/nuevo?${new URLSearchParams({ [PARAM_EVENTO]: nombre, [PARAM_EVENTO_CON]: slugDelPrimero }).toString()}`
}

/**
 * El segundo torneo arranca con la cancha, la fecha y los hoyos del primero (se juegan el mismo día en la misma
 * cancha). El hoyo de salida no se copia: depende del formato de cada uno y lo elige el organizador en «Cancha».
 */
export function configJuntoAlPrimero(primero: PrimerTorneoDelEvento, config: TournamentConfig): Partial<TournamentConfig> {
  const partial: Partial<TournamentConfig> = {
    rounds: config.rounds.map((r, i) =>
      i === 0
        ? { ...r, course_id: primero.course_id ?? r.course_id, hole_count: primero.hole_count, date: primero.date_start ?? r.date }
        : r,
    ),
  }
  // La fecha de inicio ES la de la ronda 1.
  if (primero.date_start) partial.date_start = primero.date_start
  return partial
}

/**
 * El aviso tras crear un torneo (simulación LB Open 09-dic: el organizador no supo si había quedado creado; volvía al
 * arranque o caía en un panel que dice «Borrador»). `unidos`: el segundo quedó vinculado al primero.
 */
export function avisoTrasCrear(evento: EventoNuevo | null, unidos = false): { titulo: string; texto?: string } {
  if (evento?.paso === 'primero') return { titulo: 'Torneo 1 de 2 creado', texto: 'Sigue con el segundo torneo del evento.' }
  if (evento?.paso === 'segundo' && unidos) {
    return { titulo: `«${evento.nombre}» quedó armado`, texto: 'Sus dos torneos quedaron unidos. Prepara cada uno desde acá e inícialo cuando esté listo.' }
  }
  return { titulo: 'Torneo creado' }
}

/** «Torneo 1 de 2» / «Torneo 2 de 2»: el aviso arriba del editor y del arranque. */
export function pasoDelEvento(evento: EventoNuevo): string {
  return evento.paso === 'primero' ? 'Torneo 1 de 2' : 'Torneo 2 de 2'
}

/**
 * El texto del aviso: en el segundo, con qué torneo se juega y qué hoyos juega ese (el hoyo de salida no se copia, así
 * que el organizador ve de un vistazo si le toca la otra vuelta).
 */
export function textoDelAviso(evento: EventoNuevo): string {
  if (evento.paso === 'primero') return 'Crea el torneo 1. Después sigues con el 2.'
  return `Se juega junto a «${evento.primero.name}» (${etiquetaDeLosHoyos(evento.primero)}). Al crearlo, el evento queda armado.`
}

/** El segundo torneo no puede seguir unido al primero: la pantalla lo dice en vez de caer callada a un torneo suelto. */
export type ProblemaDelEvento =
  | { tipo: 'no_se_pudo_leer'; nombre: string }
  | { tipo: 'no_encontrado'; nombre: string }
  | { tipo: 'ya_empezo'; nombre: string; primero: PrimerTorneoDelEvento }
  /** `otroEvento`: el evento real donde está el primero (puede ser este, renombrado). */
  | { tipo: 'ya_en_otro_evento'; nombre: string; primero: PrimerTorneoDelEvento; otroEvento: { slug: string; nombre: string } }
  /** Volvió atrás tras crear el segundo: el evento ya está armado. */
  | { tipo: 'ya_armado'; nombre: string; portadaSlug: string; segundoSlug: string }

export function textosDelProblema(p: ProblemaDelEvento): { titulo: string; texto: string } {
  switch (p.tipo) {
    case 'no_se_pudo_leer':
      return { titulo: 'No pudimos cargar el primer torneo', texto: `Revisa la señal y vuelve a intentar para seguir con el segundo torneo de «${p.nombre}».` }
    case 'no_encontrado':
      return { titulo: 'No encontramos el primer torneo', texto: `El primer torneo de «${p.nombre}» no está entre los que organizas. Puedes crear este suelto y unirlo después desde su panel.` }
    case 'ya_empezo':
      return { titulo: `«${p.primero.name}» ya empezó`, texto: `Solo se unen en un evento torneos que aún no empiezan. Puedes crear este torneo suelto.` }
    case 'ya_en_otro_evento':
      return {
        titulo: `«${p.primero.name}» ya está en «${p.otroEvento.nombre}»`,
        texto: `Un torneo va en un solo evento. Si «${p.otroEvento.nombre}» es este evento con otro nombre, ya está armado: revisa su portada. Si no, crea este torneo suelto.`,
      }
    case 'ya_armado':
      return { titulo: `«${p.nombre}» ya está armado`, texto: 'Los dos torneos ya están creados y unidos en la portada del evento.' }
  }
}
