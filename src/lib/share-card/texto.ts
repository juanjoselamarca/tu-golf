// Texto sobre el canvas: una línea centrada en su altura, que se achica para caber y recién después se corta.
import { partesDelNombre } from '@/lib/iniciales'
import { esConjuncionDeApellidos, esParticulaDeApellido } from '@/lib/particulas-de-apellido'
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
 * El nombre de una persona, cada vez más corto: entero, sin el apellido unido, sin los últimos apellidos (ni la partícula
 * que quedaría colgando: «Fernández de la») y al final nombre de pila y apellido. Nunca sin apellido; un «Jr.» se queda,
 * que es lo que distingue a padre e hijo.
 */
function nombresPosibles(nombre: string): string[][] {
  const { pila, apellido, sufijo, completo } = partesDelNombre(nombre)
  const todas = completo.split(' ')
  if (!apellido) return [todas, [...todas.slice(0, -1), sinApellidoUnido(todas[todas.length - 1])]]
  const cola = sufijo ? sufijo.split(' ') : []
  const posibles = [todas]
  let palabras = todas.slice(0, todas.length - cola.length)
  const delApellido = apellido.split(' ')
  const finDelApellido = palabras.lastIndexOf(delApellido[delApellido.length - 1]) + 1
  for (;;) {
    palabras = [...palabras.slice(0, -1), sinApellidoUnido(palabras[palabras.length - 1])]
    posibles.push([...palabras, ...cola])
    if (palabras.length <= finDelApellido) break
    palabras = palabras.slice(0, -1)
    while (palabras.length > finDelApellido && (esParticulaDeApellido(palabras[palabras.length - 1]) || esConjuncionDeApellidos(palabras[palabras.length - 1]))) {
      palabras = palabras.slice(0, -1)
    }
    posibles.push([...palabras, ...cola])
  }
  posibles.push([pila, ...delApellido.map(sinApellidoUnido), ...cola])
  return posibles
}

/** El nombre más completo que `cabe`; si ninguno cabe, el más corto (quien dibuja lo achica o lo corta con «…»). */
export function acortarNombre(nombre: string, cabe: (palabras: readonly string[]) => boolean): string[] {
  const posibles = nombresPosibles(nombre)
  return posibles.find(cabe) ?? posibles[posibles.length - 1]
}

/** Un texto que no es el nombre de una persona (un equipo, su lista de jugadores): se achica un poco y no pierde palabras. */
export function textoQueCabe(ctx: CanvasRenderingContext2D, texto: string, letra: Letra, ancho: number): { texto: string; letra: Letra } {
  return { texto, letra: letraQueCabe(ctx, texto, letra, ancho, Math.round(letra.px * 0.6)) }
}

/** El nombre de una persona en `ancho`: entero si cabe achicándolo un poco; si no, más corto antes que con «…». */
export function nombreQueCabe(ctx: CanvasRenderingContext2D, nombre: string, letra: Letra, ancho: number): { texto: string; letra: Letra } {
  const minimo = Math.round(letra.px * 0.72)
  return textoQueCabe(ctx, acortarNombre(nombre, p => medir(ctx, p.join(' '), { ...letra, px: minimo }) <= ancho).join(' '), letra, ancho)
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
