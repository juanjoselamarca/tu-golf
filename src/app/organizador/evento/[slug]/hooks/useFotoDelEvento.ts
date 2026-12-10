'use client'

// El selector de la foto del evento (variante B, Juanjo 10-dic): elegir una de la galería, la de cancha (sin foto) o
// subir la suya; ver el progreso y poder cancelar; guardar o quitar. La foto se guarda en los dos torneos del evento
// (`/api/eventos/[slug]/foto`). Una foto de más de 5 MB se rechaza antes de achicarla y antes de subir nada.

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/hooks/useToast'
import { resizeImage } from '@/lib/images/resize-image'
import { MIME_DE_PORTADA } from '@/lib/images/sniff-image'
import { subirConProgreso, type Subida } from '@/lib/images/subir-con-progreso'
import { AVISO_FOTO_NO_SE_ACHICA, MAX_BYTES_FOTO_ELEGIDA, avisoFotoMuyPesada } from '@/lib/eventos/galeria-de-portada'
import { LIMITE_CUERPO_SUBIDA_BYTES } from '@/lib/red/limite-cuerpo'
import { rutaPanelDelEvento } from '@/golf/torneo/entrada-del-evento'

export const AVISO_SIN_CONEXION = 'Sin conexión. Revisa tu señal e intenta de nuevo.'
export const AVISO_FORMATO = 'Sube una foto JPG, PNG o WebP.'

function mensajeDe(body: unknown, porDefecto: string): string {
  const e = (body as { error?: unknown } | null)?.error
  return typeof e === 'string' && e ? e : porDefecto
}

export interface FotoDelEventoUI {
  /** La foto elegida en pantalla (null = la de cancha). */
  elegida: string | null
  /** La que subió en esta visita (su tile «Tu foto»). */
  subida: string | null
  /** 0–100 mientras sube; null si no está subiendo. */
  progreso: number | null
  guardando: boolean
  error: string | null
  /** ¿Hay algo distinto a lo guardado? Sin cambios, «Guardar foto» no se ofrece. */
  cambiada: boolean
  elegir: (url: string | null) => void
  subir: (archivo: File) => Promise<void>
  cancelarSubida: () => void
  guardar: () => Promise<void>
  quitar: () => Promise<void>
}

export function useFotoDelEvento(slug: string, guardada: string | null): FotoDelEventoUI {
  const router = useRouter()
  const toast = useToast()
  const [elegida, setElegida] = useState<string | null>(guardada)
  const [subida, setSubida] = useState<string | null>(null)
  const [progreso, setProgreso] = useState<number | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const enCurso = useRef<Subida | null>(null)
  const ocupado = useRef(false)

  const elegir = useCallback((url: string | null) => {
    setError(null)
    setElegida(url)
  }, [])

  const subir = useCallback(async (archivo: File) => {
    setError(null)
    // Tope holgado antes de abrirla; lo que viaja se mide ya achicado (una foto de cámara de 8 MB sube sin problema).
    if (archivo.size > MAX_BYTES_FOTO_ELEGIDA) { setError(avisoFotoMuyPesada(archivo.size)); return }
    if (!MIME_DE_PORTADA.has(archivo.type)) { setError(AVISO_FORMATO); return }
    if (enCurso.current) return
    setProgreso(0)
    try {
      const chica = await resizeImage(archivo)
      // Vercel corta en 4,5 MB antes de que corra la ruta (413 en texto plano): lo que no entra no se manda.
      if (chica.size > LIMITE_CUERPO_SUBIDA_BYTES) { setError(AVISO_FOTO_NO_SE_ACHICA); return }
      const form = new FormData()
      form.append('file', chica instanceof File ? chica : new File([chica], 'portada.jpg', { type: 'image/jpeg' }))
      const s = subirConProgreso(`/api/eventos/${encodeURIComponent(slug)}/foto`, form, setProgreso)
      enCurso.current = s
      const r = await s.promesa
      if (r.status === 0) { setError(AVISO_SIN_CONEXION); return }
      const url = (r.body as { url?: unknown } | null)?.url
      if (r.status !== 200 || typeof url !== 'string') { setError(mensajeDe(r.body, 'No se pudo subir la foto.')); return }
      setSubida(url)
      setElegida(url)
    } catch (e) {
      // Cancelada por el organizador: vuelve a como estaba, sin aviso.
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError('No se pudo subir la foto.')
    } finally {
      enCurso.current = null
      setProgreso(null)
    }
  }, [slug])

  const cancelarSubida = useCallback(() => { enCurso.current?.cancelar() }, [])

  const enviar = useCallback(async (url: string | null, aviso: string) => {
    if (ocupado.current) return
    ocupado.current = true
    setGuardando(true)
    setError(null)
    try {
      const res = await fetch(`/api/eventos/${encodeURIComponent(slug)}/foto`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
      })
      if (!res.ok) {
        setError(mensajeDe(await res.json().catch(() => null), 'No se pudo guardar la foto.'))
        return
      }
      toast.showSuccess(aviso)
      router.push(rutaPanelDelEvento(slug))
      router.refresh()
    } catch {
      setError(AVISO_SIN_CONEXION)
    } finally {
      ocupado.current = false
      setGuardando(false)
    }
  }, [slug, router, toast])

  const guardar = useCallback(() => enviar(elegida, 'Foto guardada'), [enviar, elegida])
  const quitar = useCallback(async () => { setElegida(null); await enviar(null, 'Volvió la foto de cancha') }, [enviar])

  return { elegida, subida, progreso, guardando, error, cambiada: elegida !== guardada, elegir, subir, cancelarSubida, guardar, quitar }
}
