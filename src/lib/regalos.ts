/**
 * Regalos de agradecimiento: una página por persona, a la que lleva el botón «Ver tu regalo» de un aviso push.
 * Cada regalo es una imagen en /public/regalos y un texto corto. La clave es la ruta: /regalo/<clave>.
 */
export interface Regalo {
  /** Imagen 2:1 servida desde /public. */
  imagen: string
  /** Lo que dice la imagen, para lectores de pantalla. */
  alt: string
  /** Mensaje bajo la imagen. */
  mensaje: string
}

export const REGALOS: Readonly<Record<string, Regalo>> = {
  // Regalo del 15-dic-2026 (aprobado por Juanjo).
  cristobal: {
    imagen: '/regalos/gracias-cris.webp',
    alt: 'Gracias, Cris. Usuario #32. Top 3 % en rondas en C.G. Los Leones. Beta de las nuevas modalidades. 12 meses de Golfers+ Pro gratis.',
    mensaje:
      'Eres el usuario #32 de Golfers+ y de los que más rondas han jugado en C.G. Los Leones. El 12 de diciembre hicimos nuestro primer campeonato, Match Play y Scramble con 18 jugadores en vivo, y en 2027 llega Golfers+ Pro. Queremos que seas Beta de las nuevas modalidades, con 12 meses de Pro gratis desde que parta. Golfistas como tú nos dan fuerza para seguir.',
  },
}

export function regaloPorClave(clave: string): Regalo | null {
  return Object.prototype.hasOwnProperty.call(REGALOS, clave) ? REGALOS[clave] : null
}
