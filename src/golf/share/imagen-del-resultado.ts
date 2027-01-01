// ─── Dominio "compartir" · qué dice la imagen del resultado ─────────────────
// Una sola estructura para todos los formatos: una tabla corta (columnas + filas) y, si jugó solo, su tarjeta; el match
// play va cara a cara (`duelo`) en vez de tabla. El
// dibujo (`src/lib/share-card`) no sabe de golf: pinta esto. Los datos salen de la misma tabla que se ve en la ronda.
// Diseño aprobado por Juanjo el 31-dic-2026 (#1294). Puro: sin DOM, sin React.

/** Cómo salió un hoyo contra el par: la figura que lo encierra en la tarjeta. */
export type MarcaDelHoyo = 'eagle' | 'birdie' | 'bogey' | 'doble' | null

export interface HoyoDeLaImagen {
  numero: number
  /** null: ronda sin cancha, no se supone un par. */
  par: number | null
  score: number | null
  marca: MarcaDelHoyo
}

/** Nueve hoyos de la tarjeta (o menos), con su total. */
export interface MitadDeLaImagen {
  rotulo: 'OUT' | 'IN'
  hoyos: HoyoDeLaImagen[]
  par: number | null
  score: number
}

export interface FilaDeLaImagen {
  /** De quién es (jugador o equipo): con él la página abre su tarjeta. El dibujo no lo usa. */
  id: string
  /** «1», «T2»… null: no compite por un puesto (jugó solo, match, sin hándicap). */
  posicion: string | null
  /** Una línea por nombre: dos en una pareja. */
  nombres: string[]
  /** `nombres` es el nombre propio de un equipo: no se acorta como el de una persona. */
  esEquipo?: boolean
  /** Debajo del nombre, chico: los integrantes de un equipo de tres o más. */
  detalle: string | null
  /** Nombre corto, para la imagen en que manda la foto. */
  corto: string
  /** Un valor por columna, en el mismo orden. */
  valores: string[]
  /** Primer lugar (solo o empatado): va destacada. */
  gana: boolean
}

export interface LadoDelDuelo {
  nombre: string
  /** La letra de sus hoyos en la tira. */
  inicial: string
  /** «HCP 9». null: en gross no se juega con él, o no se conoce. */
  detalle: string | null
  ganados: number
  /** Ganó o, si el match se cerró sin definirse, iba arriba. */
  adelante: boolean
}

/** Match play: uno a cada lado, el resultado al medio y los hoyos jugados en orden de juego. */
export interface DueloDeLaImagen {
  lados: readonly [LadoDelDuelo, LadoDelDuelo]
  /** «3&2», «1 UP», «AS». */
  marcador: string
  empates: number
  hoyos: readonly { numero: number; gana: 'a' | 'b' | null }[]
}

export interface ImagenDelResultado {
  club: string
  fecha: string
  titulo: string
  /** Formato u hoyos, junto al título. */
  subtitulo: string | null
  /** Rótulos de las columnas; la última es la del número protagonista. */
  columnas: string[]
  filas: FilaDeLaImagen[]
  tarjeta: MitadDeLaImagen[] | null
  /** Solo match play: reemplaza a la tabla (`columnas` y `filas` van vacías). */
  duelo?: DueloDeLaImagen
}

export const TITULO_FINAL = 'Resultado final'
/** Lo que no se puede calcular o no se conoce (neto de quien no tiene hándicap). */
export const SIN_DATO = '—'

/** «+3», «E», «−2» con el signo menos tipográfico: en grande, el guion se ve como un error. */
export function conMenos(texto: string): string {
  return texto.replace(/^-/, '−')
}

export function marcaDelHoyo(score: number | null, par: number | null): MarcaDelHoyo {
  if (score == null || par == null) return null
  const d = score - par
  return d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 1 ? 'bogey' : d >= 2 ? 'doble' : null
}

/** «Match Play Neto», «9 hoyos», «Scramble Gross, 9 hoyos»: lo que no se da por entendido (stroke play de 18 no se dice). */
export function subtituloDeLaImagen(formato: string | null, hoyos: number | null): string | null {
  const partes = [formato, hoyos != null && hoyos !== 18 ? `${hoyos} ${hoyos === 1 ? 'hoyo' : 'hoyos'}` : null].filter(Boolean)
  return partes.length > 0 ? partes.join(', ') : null
}
