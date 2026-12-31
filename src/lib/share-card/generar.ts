// La imagen del resultado como archivo, lista para compartir.
import type { ImagenDelResultado } from '@/golf/share/imagen-del-resultado'
import { ALTO, ANCHO, FAMILIA, PESOS } from './estilo'
import { dibujarResultado, type FotoDibujable } from './dibujar'
import type { VarianteDeImagen } from './disposicion'

/** JPEG: con foto pesa la cuarta parte que un PNG, y WhatsApp lo recomprime igual. */
export const TIPO_DE_IMAGEN = 'image/jpeg'
export const ARCHIVO_DE_IMAGEN = 'golfers-resultado.jpg'

/** El canvas no espera a la letra: sin esto la primera imagen sale en la del sistema. Si no carga, sale igual. */
async function esperarLetra() {
  try {
    await Promise.all(PESOS.map(p => document.fonts.load(`${p} 40px ${FAMILIA}`)))
  } catch { /* se dibuja con la letra del sistema */ }
}

export async function generarImagen(imagen: ImagenDelResultado, foto: FotoDibujable | null, variante: VarianteDeImagen): Promise<Blob> {
  await esperarLetra()
  const canvas = document.createElement('canvas')
  canvas.width = ANCHO
  canvas.height = ALTO
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('sin canvas 2d para la imagen del resultado')
  dibujarResultado(ctx, imagen, foto, variante)
  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('el canvas no entregó la imagen'))), TIPO_DE_IMAGEN, 0.92)
  })
}
