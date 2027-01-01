// FUENTE ÚNICA de la galería de fotos de portada del evento (Juanjo 10-dic, variante B): fotos de banco libre (Pexels,
// créditos en public/eventos/galeria/CREDITOS.md), nunca oficiales de Augusta ni del PGA. Sin foto elegida, la de
// cancha de la marca (`FOTO_DE_CANCHA`). El organizador también puede subir la suya (`tournaments.cover_image_url`).

export interface FotoDeLaGaleria {
  /** Ruta pública, la que se guarda en `cover_image_url`. */
  src: string
  /** Para el lector de pantalla del selector. */
  descripcion: string
  /** Crédito (Pexels License: no obligatorio, se da igual). */
  autor: string
  /** Qué parte se conserva al recortarla a lo ancho, de 0 (izquierda, arriba) a 1. */
  encuadre: { x: number; y: number }
}

const DIR = '/eventos/galeria'

export const GALERIA_DE_PORTADA: readonly FotoDeLaGaleria[] = [
  { src: `${DIR}/01-fairway-cerros.webp`, descripcion: 'Fairway con cerros', autor: 'Ryan Lansdown', encuadre: { x: 0.5, y: 0.55 } },
  { src: `${DIR}/02-green-atardecer.webp`, descripcion: 'Green al atardecer', autor: 'Benny Hassum', encuadre: { x: 0.5, y: 0.62 } },
  { src: `${DIR}/03-bandera-roja.webp`, descripcion: 'Bandera roja en el green', autor: 'Rushay Booysen', encuadre: { x: 0.5, y: 0.18 } },
  { src: `${DIR}/06-green-pinos.webp`, descripcion: 'Green entre pinos', autor: 'Pixabay', encuadre: { x: 0.5, y: 0.6 } },
  { src: `${DIR}/07-lago-y-bunker.webp`, descripcion: 'Lago y bunker', autor: 'CK Seng', encuadre: { x: 0.5, y: 0.6 } },
  { src: `${DIR}/08-bandera-mar.webp`, descripcion: 'Bandera frente al mar', autor: 'Anthony', encuadre: { x: 0.5, y: 0.32 } },
  { src: `${DIR}/09-fairway-luz-tarde.webp`, descripcion: 'Fairway con luz de tarde', autor: 'James LaMorder', encuadre: { x: 0.5, y: 0.6 } },
  { src: `${DIR}/11-fairway-con-niebla.webp`, descripcion: 'Golfista lejano en un fairway con niebla', autor: 'Anthony', encuadre: { x: 0.5, y: 0.6 } },
  { src: `${DIR}/12-green-con-bunkers.webp`, descripcion: 'Golfistas en un green con bunkers', autor: 'Ryan Klaus', encuadre: { x: 0.5, y: 0.6 } },
]

/** La vista previa del link en el chat: la medida que WhatsApp y las redes muestran grande, y el peso que aceptan. */
export const VISTA_PREVIA = { ancho: 1200, alto: 630, maxBytes: 300 * 1024 } as const

/** La foto lista para la vista previa (JPG con la marca). La genera `scripts/generar-vistas-previas.mjs`. */
export function vistaPreviaDeLaFoto(foto: FotoDeLaGaleria): string {
  return foto.src.replace(`${DIR}/`, `${DIR}/vista-previa/`).replace(/\.webp$/, '.jpg')
}

/**
 * La lámina de arriba del editor y del panel del torneo cuando el torneo todavía no tiene foto propia: un golfista lejano,
 * sin cara ni marcas (misión crear torneo, 17-dic). Con `cover_image_url`, manda la del torneo.
 */
export const FOTO_DE_LA_LAMINA = `${DIR}/11-fairway-con-niebla.webp`

/** La foto de la lámina: la del torneo y, sin una, la de la galería. */
export function fotoDeLaLamina(portada: string | null | undefined): string {
  return portada?.trim() || FOTO_DE_LA_LAMINA
}

/** ¿La URL es una foto de la galería? (lo único que se acepta como foto «elegida» sin subir un archivo). */
export function esFotoDeLaGaleria(url: string | null | undefined): boolean {
  return !!url && GALERIA_DE_PORTADA.some((f) => f.src === url)
}

/**
 * ¿Este `cover_image_url` se pinta como portada? Una URL http(s) (lo que se sube a Storage o se pega en editar) o una
 * foto de la galería (ruta relativa). FUENTE ÚNICA: la ficha y la vista previa del organizador muestran la portada con
 * el mismo predicado; el campo de editar es texto libre y cualquier otra cosa no es una foto.
 */
export function esPortadaMostrable(url: string | null | undefined): url is string {
  return !!url && (/^https?:\/\/\S+$/i.test(url.trim()) || esFotoDeLaGaleria(url.trim()))
}

/** Tope del archivo guardado en Storage (el bucket `tournament-covers` tiene el mismo). FUENTE ÚNICA. */
export const MAX_BYTES_FOTO_DE_PORTADA = 5 * 1024 * 1024

/**
 * Tope de la foto que ELIGE el organizador, antes de achicarla: holgado (una foto de cámara pesa 3 a 12 MB y se achica
 * en el teléfono a ~200 KB). Lo que viaja al servidor se valida después de achicar, contra `LIMITE_CUERPO_SUBIDA_BYTES`.
 * Este tope solo evita abrir en el teléfono un archivo que no es una foto de cámara.
 */
export const MAX_BYTES_FOTO_ELEGIDA = 25 * 1024 * 1024

/** Formatos de foto que se aceptan (el `accept` del selector y lo que validan las rutas). FUENTE ÚNICA. */
export const TIPOS_DE_FOTO_DE_PORTADA = ['image/jpeg', 'image/png', 'image/webp'] as const

/** «7,4 MB»: el peso de una foto, como lo lee el organizador. */
export function pesoEnMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`
}

/** «25 MB»: un tope, sin decimales. */
const tope = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`

/** «JPG, PNG o WebP · hasta 25 MB»: lo que se puede subir, de las constantes. */
export const TEXTO_DE_LO_QUE_SE_SUBE = `JPG, PNG o WebP · hasta ${tope(MAX_BYTES_FOTO_ELEGIDA)}`

/** El aviso de una foto demasiado pesada para abrirla (estado de error del selector). */
export function avisoFotoMuyPesada(bytes: number): string {
  return `Esa foto pesa ${pesoEnMb(bytes)}. Elige una de hasta ${tope(MAX_BYTES_FOTO_ELEGIDA)}.`
}

/** Achicada, la foto sigue pasándose de lo que puede viajar (rarísimo: una foto enorme que no se pudo comprimir). */
export const AVISO_FOTO_NO_SE_ACHICA = 'No se pudo achicar esa foto. Prueba con otra.'

/**
 * La foto del evento: la del primer torneo y, si no tiene, la del segundo. null = sin foto (la vista pone la de cancha
 * de la marca). FUENTE ÚNICA para la portada y la cabecera del en vivo (Juanjo 10-dic: «¿por qué no se pueden agregar
 * fotos?»; ya se suben al armar el torneo).
 */
export function fotoDelEvento(evento: { primero: { cover_image_url?: string | null }; segundo: { cover_image_url?: string | null } }): string | null {
  return evento.primero.cover_image_url?.trim() || evento.segundo.cover_image_url?.trim() || null
}
