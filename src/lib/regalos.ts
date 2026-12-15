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
  /** Mensaje bajo la imagen. */
  mensaje: string
  aviso: { titulo: string; texto: string; boton: string }
  /** Datos de la imagen. En `texto`, **negrita** y \n para cambiar de línea. */
  tarjeta: { saludo: string; nombre: string; puntos: { icono: IconoRegalo; texto: string }[] }
}

export const REGALOS: Readonly<Record<string, Regalo>> = datos as Record<string, Regalo>

/** Lo que dice la imagen, para lectores de pantalla: sale de los mismos datos con que se genera. */
export function altDeRegalo(r: Regalo): string {
  const plano = (t: string) => t.replace(/\*\*/g, '').replace(/\s*\n\s*/g, ' ').trim()
  return [`${r.tarjeta.saludo} ${r.tarjeta.nombre}`, ...r.tarjeta.puntos.map((p) => plano(p.texto))]
    .map((t) => t.replace(/[.\s]+$/, ''))
    .join('. ') + '.'
}

export function regaloPorClave(clave: string): Regalo | null {
  return Object.prototype.hasOwnProperty.call(REGALOS, clave) ? REGALOS[clave] : null
}
