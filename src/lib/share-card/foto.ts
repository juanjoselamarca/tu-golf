// La foto de la imagen del resultado: una de la galería, siempre la misma para una ronda, o la que elige el jugador.
import { GALERIA_DE_PORTADA, type FotoDeLaGaleria } from '@/lib/eventos/galeria-de-portada'
import type { FotoDibujable } from './dibujar'

/**
 * Qué foto le toca a una ronda: van cambiando entre rondas, pero la misma ronda sale siempre con la misma (la imagen,
 * la vista previa del link y su página).
 */
export function fotoDeLaRonda(codigo: string): FotoDeLaGaleria {
  let h = 0
  for (const c of codigo) h = (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0
  return GALERIA_DE_PORTADA[h % GALERIA_DE_PORTADA.length]
}

function cargar(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`no se pudo abrir la foto ${src.slice(0, 60)}`))
    img.src = src
  })
}

export async function cargarFotoDeLaGaleria(foto: FotoDeLaGaleria): Promise<FotoDibujable> {
  const imagen = await cargar(foto.src)
  return { imagen, ancho: imagen.naturalWidth, alto: imagen.naturalHeight, encuadre: foto.encuadre }
}

/** La foto del jugador: no sale del teléfono, solo se dibuja en la imagen. Encuadre un poco arriba, donde van las caras. */
export async function cargarFotoPropia(archivo: Blob): Promise<FotoDibujable> {
  const url = URL.createObjectURL(archivo)
  try {
    const imagen = await cargar(url)
    // Decodificada antes de soltar la URL: Safari dibuja en blanco una imagen a medio decodificar.
    await imagen.decode?.()
    return { imagen, ancho: imagen.naturalWidth, alto: imagen.naturalHeight, encuadre: { x: 0.5, y: 0.38 } }
  } finally {
    URL.revokeObjectURL(url)
  }
}
