// A qué «Evento de dos formatos» pertenece cada borrador, guardado en este navegador.
//
// El paso del evento vive en la URL (`?evento=…&eventoCon=…`). Un borrador retomado por otra puerta — «Continuar un
// borrador» desde Nuevo torneo a secas, la tarjeta de Mis Torneos o volver a entrar tras vencer la sesión — llegaba
// solo con `?draft=` y se creaba suelto, sin unirse a su evento ni avisar. Al abrirlo dentro del evento se anota acá,
// y al abrirlo sin el evento el editor lo devuelve a su URL completa. Se olvida al crearlo o al dejar el evento.

import { nombreDelEvento, parametrosDelEvento, PARAM_EVENTO, PARAM_EVENTO_CON, type EventoNuevo } from './evento-nuevo'

const PREFIJO = 'golfers:evento-del-borrador:'

/** Lo mínimo para volver a la URL del evento: el nombre y, en el segundo, el slug del primero. */
export interface EventoDelBorrador {
  nombre: string
  eventoCon?: string
}

function almacen(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null // modo privado o almacenamiento bloqueado: se sigue sin recordar.
  }
}

export function recordarEventoDelBorrador(draftId: string, evento: EventoNuevo | null): void {
  if (!evento) return
  const valor: EventoDelBorrador = evento.paso === 'segundo'
    ? { nombre: evento.nombre, eventoCon: evento.primero.slug }
    : { nombre: evento.nombre }
  try {
    almacen()?.setItem(PREFIJO + draftId, JSON.stringify(valor))
  } catch {
    // Lleno o bloqueado: el borrador sigue funcionando dentro del evento; solo no se recuerda.
  }
}

export function eventoRecordadoDelBorrador(draftId: string): EventoDelBorrador | null {
  let crudo: string | null = null
  try {
    crudo = almacen()?.getItem(PREFIJO + draftId) ?? null
  } catch {
    return null
  }
  if (!crudo) return null
  try {
    const v = JSON.parse(crudo) as Partial<EventoDelBorrador> | null
    const nombre = nombreDelEvento(v?.nombre)
    if (!nombre) return null
    const eventoCon = typeof v?.eventoCon === 'string' && v.eventoCon.trim() ? v.eventoCon.trim() : undefined
    return eventoCon ? { nombre, eventoCon } : { nombre }
  } catch {
    return null
  }
}

export function olvidarEventoDelBorrador(draftId: string | null | undefined): void {
  if (!draftId) return
  try {
    almacen()?.removeItem(PREFIJO + draftId)
  } catch {
    // nada que hacer
  }
}

/** La URL del editor con el borrador dentro de su evento. */
export function rutaDelBorradorEnSuEvento(draftId: string, e: EventoDelBorrador): string {
  const p = new URLSearchParams({ draft: draftId })
  return `/organizador/nuevo?${p.toString()}${parametrosDeLoRecordado(e)}`
}

/** El borrador con los parámetros de su evento (el vigente en pantalla), para volver al mismo lugar. */
export function rutaDelBorrador(draftId: string, evento: EventoNuevo | null): string {
  return `/organizador/nuevo?${new URLSearchParams({ draft: draftId }).toString()}${parametrosDelEvento(evento)}`
}

function parametrosDeLoRecordado(e: EventoDelBorrador): string {
  const p = new URLSearchParams({ [PARAM_EVENTO]: e.nombre })
  if (e.eventoCon) p.set(PARAM_EVENTO_CON, e.eventoCon)
  return `&${p.toString()}`
}
