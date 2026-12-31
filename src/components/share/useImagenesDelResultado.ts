'use client'

// Las dos imágenes del resultado (la tabla y la foto), listas ANTES de que alguien toque «Compartir»: el teléfono solo
// abre su hoja si el toque es reciente, y generarlas en ese momento la bloqueaba.
import { useCallback, useEffect, useState } from 'react'
import type { ImagenDelResultado } from '@/golf/share/imagen-del-resultado'
import { captureError } from '@/lib/error-tracking'
import { cargarFotoDeLaGaleria, cargarFotoPropia, fotoDeLaRonda } from '@/lib/share-card/foto'
import type { FotoDibujable } from '@/lib/share-card/dibujar'
import type { VarianteDeImagen } from '@/lib/share-card/disposicion'
import { generarImagen } from '@/lib/share-card/generar'

export type ImagenesDelResultado = Readonly<Record<VarianteDeImagen, Blob>>

export interface UseImagenesDelResultado {
  imagenes: ImagenesDelResultado | null
  /** Generando: todavía no hay nada que compartir. */
  preparando: boolean
  fotoPropia: boolean
  ponerFoto: (archivo: File) => Promise<void>
  quitarFoto: () => void
  /** La foto elegida no se pudo abrir (la imagen sigue con la anterior). */
  errorDeFoto: boolean
}

/** La foto que toca, o null (la imagen sale sobre un color liso): sin señal igual se comparte. */
async function fotoDeSiempre(codigo: string): Promise<FotoDibujable | null> {
  try {
    return await cargarFotoDeLaGaleria(fotoDeLaRonda(codigo))
  } catch (err) {
    captureError(err, { context: 'compartir.fotoDeLaGaleria', meta: { codigo } })
    return null
  }
}

export function useImagenesDelResultado(imagen: ImagenDelResultado, codigo: string): UseImagenesDelResultado {
  const [imagenes, setImagenes] = useState<ImagenesDelResultado | null>(null)
  const [preparando, setPreparando] = useState(true)
  const [propia, setPropia] = useState<FotoDibujable | null>(null)
  const [errorDeFoto, setErrorDeFoto] = useState(false)

  useEffect(() => {
    let vigente = true
    setPreparando(true)
    void (async () => {
      try {
        const foto = propia ?? await fotoDeSiempre(codigo)
        const [tarjeta, conFoto] = [await generarImagen(imagen, foto, 'tarjeta'), await generarImagen(imagen, foto, 'foto')]
        if (vigente) setImagenes({ tarjeta, foto: conFoto })
      } catch (err) {
        captureError(err, { context: 'compartir.generarImagen', meta: { codigo } })
        if (!vigente) return
        // Falló con la foto del jugador: se vuelve a la nuestra y las imágenes anteriores siguen a la vista.
        if (propia) { setErrorDeFoto(true); setPropia(null) }
        // Sin imagen se comparte el link, que siempre está.
        else setImagenes(null)
      } finally {
        if (vigente) setPreparando(false)
      }
    })()
    return () => { vigente = false }
  }, [imagen, codigo, propia])

  const ponerFoto = useCallback(async (archivo: File) => {
    try {
      const foto = await cargarFotoPropia(archivo)
      setErrorDeFoto(false)
      setPropia(foto)
    } catch {
      setErrorDeFoto(true)
    }
  }, [])
  const quitarFoto = useCallback(() => { setErrorDeFoto(false); setPropia(null) }, [])

  return { imagenes, preparando, fotoPropia: propia != null, ponerFoto, quitarFoto, errorDeFoto }
}
