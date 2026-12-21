// src/lib/dos-formatos-cliente.ts
//
// «Torneo dos formatos» del lado del cliente: la ruta de la API (`/api/torneos/[slug]/dos-formatos`), el cuerpo para
// unir dos torneos y la marca en la URL del panel cuando un torneo recién creado quedó por unir a su evento. Una sola
// fuente para el panel (`useTorneoDosFormatos`) y para Nuevo torneo (`useDraftActions`).

import { nombreDelEventoValido } from '@/golf/torneo/dos-formatos'
import { rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'

export function rutaApiDosFormatos(slug: string): string {
  return `/api/torneos/${encodeURIComponent(slug)}/dos-formatos`
}

export interface PedidoDeUnion {
  otroTorneoId: string
  nombre: string
  /** true = el torneo de la ruta va arriba en la portada (se juega primero). */
  esteArriba: boolean
}

/** Cuerpo del POST que une dos torneos en un evento. */
export function cuerpoParaUnir(p: PedidoDeUnion): string {
  return JSON.stringify({ otroTorneoId: p.otroTorneoId, nombre: p.nombre.trim(), esteArriba: p.esteArriba })
}

/** El nombre del evento en una URL (Nuevo torneo y el panel). */
export const PARAM_NOMBRE_DEL_EVENTO = 'evento'
/** En el panel: el torneo con el que este quedó por unirse. */
export const PARAM_UNIR_CON = 'unirCon'

/** Un torneo que se creó para un evento y no alcanzó a unirse: el panel lo avisa y deja la unión lista. */
export interface UnionPendiente {
  otroTorneoId: string
  nombre: string
}

/** El panel del torneo recién creado, en «Preparar», con la unión pendiente marcada. */
export function rutaDelPanelParaUnir(slug: string, u: UnionPendiente): string {
  const p = new URLSearchParams({ [PARAM_UNIR_CON]: u.otroTorneoId, [PARAM_NOMBRE_DEL_EVENTO]: u.nombre })
  return `${rutaPanelDelTorneo(slug, 'preparar')}&${p.toString()}`
}

/** La unión pendiente de la URL del panel; null si no hay o no sirve. */
export function unionPendienteDeLaUrl(params: { get(clave: string): string | null } | null | undefined): UnionPendiente | null {
  const otroTorneoId = params?.get(PARAM_UNIR_CON)?.trim()
  const nombre = params?.get(PARAM_NOMBRE_DEL_EVENTO)?.trim()
  if (!otroTorneoId || !nombre || !nombreDelEventoValido(nombre)) return null
  return { otroTorneoId, nombre }
}

/** Ya unidos: la marca sale de la URL del panel (sin ir al servidor, como las pestañas) para que no vuelva a avisar. */
export function quitarUnionPendienteDeLaUrl(): void {
  const params = new URLSearchParams(window.location.search)
  if (!params.has(PARAM_UNIR_CON)) return
  params.delete(PARAM_UNIR_CON)
  params.delete(PARAM_NOMBRE_DEL_EVENTO)
  const resto = params.toString()
  window.history.replaceState(null, '', `${window.location.pathname}${resto ? `?${resto}` : ''}`)
}
