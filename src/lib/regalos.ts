/**
 * Regalos de agradecimiento: una página por persona (/regalo/<clave>), a la que lleva el botón del aviso push.
 * La fuente es regalos.json: de ahí salen la página, la imagen (scripts/regalos/crear-imagen.mjs) y el aviso
 * (scripts/regalos/enviar.mjs). Cómo agregar uno: scripts/regalos/LEEME.md.
 */
import datos from './regalos.json'

export type IconoRegalo = 'usuario' | 'bandera' | 'matraz' | 'estrella' | 'trofeo' | 'corazon'

export interface Regalo {
  nota?: string
  /** Imagen 2:1 servida desde /public (la genera crear-imagen.mjs). */
  imagen: string
  /** Lo que dice la imagen, para lectores de pantalla. */
  alt: string
  /** Mensaje bajo la imagen. */
  mensaje: string
  aviso: { titulo: string; texto: string; boton: string }
  /** Datos de la imagen. En `texto`, **negrita** y \n para cambiar de línea. */
  tarjeta: { saludo: string; nombre: string; puntos: { icono: IconoRegalo; texto: string }[] }
}

export const REGALOS: Readonly<Record<string, Regalo>> = datos as Record<string, Regalo>

export function regaloPorClave(clave: string): Regalo | null {
  return Object.prototype.hasOwnProperty.call(REGALOS, clave) ? REGALOS[clave] : null
}
