// Medidas y colores de la imagen del resultado: 1080×1350 (4:5, lo que más alto muestra Instagram sin recortar).
// Diseño aprobado por Juanjo el 31-dic-2026 (#1294): fondo blanco, una sola letra y un solo acento, el dorado del
// primer lugar. Los colores van literales porque un canvas no lee las variables CSS, y la imagen es igual en los dos temas.
export const ANCHO = 1080
export const ALTO = 1350
export const MARGEN = 60
/** Aire bajo la última fila. */
export const PIE = 22

export const ALTO_CABECERA = 136
export const ALTO_TITULOS = 92
export const ALTO_FILA = 122
export const ALTO_GANADOR = 176
export const ALTO_GANADOR_EMPATADO = 150
/** Filas de dos nombres o con integrantes debajo. */
export const ALTO_FILA_DOBLE = 150
export const ALTO_GANADOR_DOBLE = 190
/** Una mitad de la tarjeta: aire, Hoyo, Par y Score. */
export const TARJETA = { aire: 22, renglon: 42, score: 84, rotulo: 112 } as const
/** La franja de los demás en la imagen en que manda la foto. */
export const ALTO_FRANJA = 104
/** Match play: la franja de los dos lados (en la imagen de la foto, más baja), y la tira de hoyos. */
export const DUELO = { alto: 230, altoConFoto: 196, numero: 40, casilla: 68, filaDeHoyos: 128 } as const
export const ALTO_CUENTAS = 112
export const HOYOS_POR_FILA = 9
/** Con muchos jugadores las filas se achican antes que dejar la foto bajo esto. */
export const FOTO_MINIMA = 250

export const COLOR = {
  fondo: '#ffffff', navy: '#070d18', texto: '#070d18', gris: '#555d69',
  linea: '#e3e6ea', lineaTarjeta: '#d5d9df', lineaNavy: '#2c3648', grisSobreNavy: '#c3c8d0',
  mas: '#D4A442', oro: '#E0B454', birdie: '#b98d22', birdieTexto: '#7a5c0e', bogey: '#6a7382',
  sinFoto: '#2f4a36',
} as const

export const FAMILIA = "'DM Sans', system-ui, -apple-system, 'Segoe UI', sans-serif"
export const PESOS = [400, 500, 600, 700] as const
export type Peso = typeof PESOS[number]
