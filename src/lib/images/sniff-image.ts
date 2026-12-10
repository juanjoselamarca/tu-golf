// Valida por los primeros bytes que un archivo subido es de verdad JPG, PNG o WebP. FUENTE ÚNICA: la usan las rutas que
// suben fotos de portada (borrador del torneo y foto del evento).
import { TIPOS_DE_FOTO_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'

/**
 * Sniff de magic bytes para validar que el archivo realmente es del tipo
 * que su MIME header declara. Defense-in-depth: el header lo puede mentir
 * un cliente scripted, pero los primeros bytes no.
 */
export async function sniffImageMagic(file: File): Promise<'jpeg' | 'png' | 'webp' | null> {
  const buf = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg'
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png'
  // WebP: 52 49 46 46 ?? ?? ?? ?? 57 45 42 50  ("RIFF....WEBP")
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
      && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return 'webp'
  return null
}

/** Los tipos que se aceptan como foto de portada. */
export const MIME_DE_PORTADA: ReadonlySet<string> = new Set(TIPOS_DE_FOTO_DE_PORTADA)
