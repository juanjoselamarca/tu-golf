/**
 * Regalos de agradecimiento: una página por persona (/regalo/<clave>), a la que lleva el botón del aviso push.
 * La fuente es regalos.json: de ahí salen la página con el pase (componente RegaloRevelado) y el aviso
 * (scripts/regalos/enviar.mjs). Cómo agregar uno: scripts/regalos/LEEME.md.
 */
import datos from './regalos.json'

export interface DatoPase {
  etiqueta: string
  valor: string
}

export interface Regalo {
  nota?: string
  /** Nombre corto con que se le habla (nunca el apellido: el repo es público). */
  para: string
  /** El pase que aparece al abrir el regalo. */
  pase: { titulo: string; beneficio: string; detalle: string; datos: DatoPase[] }
  /** Una o dos frases bajo el pase. No repite lo que dice el pase. */
  mensaje: string
  aviso: { titulo: string; texto: string; boton: string }
}

export const REGALOS: Readonly<Record<string, Regalo>> = datos as Record<string, Regalo>

/** Eventos de analytics: se abrió el regalo y se aceptó. */
export const EVENTO_REGALO_ABIERTO = 'regalo_abierto'
export const EVENTO_REGALO_ACEPTADO = 'regalo_aceptado'

export function regaloPorClave(clave: string): Regalo | null {
  return Object.prototype.hasOwnProperty.call(REGALOS, clave) ? REGALOS[clave] : null
}
