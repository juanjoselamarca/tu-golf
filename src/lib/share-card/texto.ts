// Texto sobre el canvas: una línea centrada en su altura, que se achica para caber y recién después se corta.
import { FAMILIA, type Peso } from './estilo'

export interface Letra {
  px: number
  peso: Peso
  color: string
  /** Interletraje en em (−0.02 en los números grandes). */
  aire?: number
}

/** Interletraje donde el navegador lo soporta (Safari lo sumó tarde): sin él la imagen sale igual, un poco más suelta. */
function ponerLetra(ctx: CanvasRenderingContext2D, l: Letra) {
  ctx.font = `${l.peso} ${l.px}px ${FAMILIA}`
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(l.aire ?? 0) * l.px}px`
}

export function medir(ctx: CanvasRenderingContext2D, texto: string, letra: Letra): number {
  ponerLetra(ctx, letra)
  return ctx.measureText(texto).width
}

/** La letra al tamaño más grande que cabe en `ancho`, sin bajar de `minimo`. */
export function letraQueCabe(ctx: CanvasRenderingContext2D, texto: string, letra: Letra, ancho: number, minimo: number): Letra {
  let px = letra.px
  while (px > minimo && medir(ctx, texto, { ...letra, px }) > ancho) px -= 1
  return { ...letra, px }
}

/** El texto entero, o cortado con «…» si ni al mínimo cabe. */
export function recortar(ctx: CanvasRenderingContext2D, texto: string, letra: Letra, ancho: number): string {
  if (medir(ctx, texto, letra) <= ancho) return texto
  const letras = [...texto]
  while (letras.length > 1 && medir(ctx, `${letras.join('').trimEnd()}…`, letra) > ancho) letras.pop()
  return `${letras.join('').trimEnd()}…`
}

/** Sin el segundo apellido unido («Fernández-Concha» → «Fernández»). */
const sinApellidoUnido = (palabra: string): string => palabra.replace(/(.{2})-.+$/u, '$1')

/**
 * Acorta un nombre hasta que `cabe`, de atrás para adelante: primero el apellido unido y después el último entero. Nunca
 * al revés: «María José Fernández-Concha» sin su última palabra queda sin apellido.
 */
export function acortarNombre(nombre: string, cabe: (palabras: readonly string[]) => boolean): string[] {
  let palabras = nombre.trim().split(/\s+/)
  while (!cabe(palabras)) {
    const corta = sinApellidoUnido(palabras[palabras.length - 1])
    if (corta !== palabras[palabras.length - 1]) palabras = [...palabras.slice(0, -1), corta]
    else if (palabras.length > 2) palabras = palabras.slice(0, -1)
    else break
  }
  return palabras
}

/**
 * Un nombre propio en `ancho`: entero si cabe achicándolo un poco; si no, sin los últimos apellidos («Juan Ignacio
 * Undurraga», «Maximiliano Fernández») antes que cortado con «…».
 */
export function nombreQueCabe(ctx: CanvasRenderingContext2D, nombre: string, letra: Letra, ancho: number): { texto: string; letra: Letra } {
  const minimo = Math.round(letra.px * 0.72)
  const texto = acortarNombre(nombre, p => medir(ctx, p.join(' '), { ...letra, px: minimo }) <= ancho).join(' ')
  return { texto, letra: letraQueCabe(ctx, texto, letra, ancho, Math.round(letra.px * 0.6)) }
}

/** Pinta `texto` con su alto de mayúscula centrado en `centroY`. */
export function escribir(ctx: CanvasRenderingContext2D, texto: string, x: number, centroY: number, letra: Letra, alinea: 'left' | 'right' | 'center' = 'left') {
  ponerLetra(ctx, letra)
  ctx.textAlign = alinea
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = letra.color
  // 0,7 em es el alto de las mayúsculas y los números de DM Sans.
  ctx.fillText(texto, x, centroY + letra.px * 0.35)
}
