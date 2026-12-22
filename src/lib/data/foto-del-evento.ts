// La foto del evento de dos formatos (variante B, Juanjo 10-dic): se guarda en `tournaments.cover_image_url` de LOS DOS
// torneos (`fotoDelEvento` lee la del primero y, sin ella, la del segundo: guardar o quitar en uno solo dejaría la vieja
// del otro). Sin columna nueva ni migración. Puede ser una foto de la galería (`GALERIA_DE_PORTADA`), una que subió el
// organizador a Storage (bajo `eventos/<id>/` del bucket de portadas) o null (vuelve la foto de cancha).
// Quién puede: quien edita los dos torneos (`tournament.edit`, dueño o admin), igual que el panel del evento.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { getViewerTournamentAccess } from '@/lib/data/tournaments/viewer-access'
import { fetchPortadaPorSlug, fotoDelEvento } from '@/lib/data/torneos-dos-formatos'
import { esFotoDeLaGaleria } from '@/lib/eventos/galeria-de-portada'
import { captureError } from '@/lib/error-tracking'

export const BUCKET_DE_PORTADAS = 'tournament-covers'

/** Carpeta del bucket donde van las fotos que sube el organizador para un evento. */
export function carpetaDelEvento(eventoId: string): string {
  return `eventos/${eventoId}/`
}

/** URL pública de la carpeta del evento en Storage (lo único subido que se acepta guardar). */
export function prefijoPublicoDelEvento(supabaseUrl: string, eventoId: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET_DE_PORTADAS}/${carpetaDelEvento(eventoId)}`
}

/** ¿Se puede guardar esta foto para este evento? null (quitar), una de la galería o una subida a SU carpeta. */
export function fotoPermitida(url: string | null, eventoId: string, supabaseUrl: string): boolean {
  if (url === null) return true
  if (esFotoDeLaGaleria(url)) return true
  const prefijo = prefijoPublicoDelEvento(supabaseUrl, eventoId)
  return url.startsWith(prefijo) && !url.slice(prefijo.length).includes('/') && !url.includes('..')
}

/** El archivo de la carpeta del evento al que apunta la URL («1765400000.jpg»), o null si no es una subida suya. */
export function archivoDelEvento(url: string | null, eventoId: string, supabaseUrl: string): string | null {
  if (!url || esFotoDeLaGaleria(url) || !fotoPermitida(url, eventoId, supabaseUrl)) return null
  return url.slice(prefijoPublicoDelEvento(supabaseUrl, eventoId).length) || null
}

/**
 * Borra de la carpeta del evento las fotos que ya no usa nadie (la reemplazada, las subidas que no se guardaron): todo
 * menos las de `conservar` (URLs: la guardada, la recién subida; null y las de la galería no cuentan). Si una URL a
 * conservar es una subida que no se reconoce como archivo de la carpeta, no se borra NADA: nunca la foto en uso.
 * Best effort: si Storage falla queda registrado y la foto se guarda igual (un archivo de más no rompe nada).
 */
export async function limpiarFotosDelEvento(eventoId: string, conservar: ReadonlyArray<string | null>, supabaseUrl: string): Promise<void> {
  try {
    const quedan = new Set<string>()
    for (const url of conservar) {
      if (!url || esFotoDeLaGaleria(url)) continue
      const archivo = archivoDelEvento(url, eventoId, supabaseUrl)
      if (!archivo) return
      quedan.add(archivo)
    }
    const bucket = createAdminClient().storage.from(BUCKET_DE_PORTADAS)
    const carpeta = carpetaDelEvento(eventoId)
    const { data, error } = await bucket.list(carpeta.slice(0, -1), { limit: 1000 })
    if (error) throw error
    const sobran = (data ?? []).map((f) => f.name).filter((n) => n && !quedan.has(n)).map((n) => `${carpeta}${n}`)
    if (sobran.length === 0) return
    const { error: errBorrar } = await bucket.remove(sobran)
    if (errBorrar) throw errBorrar
  } catch (e) {
    void captureError(e, { context: 'evento.foto.limpiar', level: 'warning', meta: { eventoId } })
  }
}

export interface EventoEditable {
  id: string
  slug: string
  nombre: string
  torneos: readonly [string, string]
  foto: string | null
  /** La foto guardada en cada torneo: al subir otra, ninguna de las dos se borra (aunque difieran). */
  guardadas: readonly [string | null, string | null]
}

/**
 * El evento si `userId` edita sus dos torneos; null si no existe, no se ve o no lo edita. Un error leyendo lanza.
 */
export async function eventoQueEdita(supabase: SupabaseClient, slug: string, userId: string): Promise<EventoEditable | null> {
  const evento = await fetchPortadaPorSlug(supabase, slug)
  if (!evento) return null
  const accesos = await Promise.all([evento.primero, evento.segundo].map((t) => getViewerTournamentAccess(t, userId)))
  if (!accesos.every((a) => a.can('tournament.edit'))) return null
  return { id: evento.id, slug: evento.slug, nombre: evento.nombre, torneos: [evento.primero.id, evento.segundo.id], foto: fotoDelEvento(evento),
    guardadas: [evento.primero.cover_image_url ?? null, evento.segundo.cover_image_url ?? null] }
}

/** Guarda (o quita, con null) la foto en los dos torneos, en un solo UPDATE. Devuelve false si la base la rechazó. */
export async function guardarFotoDelEvento(evento: Pick<EventoEditable, 'torneos'>, url: string | null): Promise<boolean> {
  // Con el cliente de servicio: el acceso ya se validó (`eventoQueEdita`) y un admin del torneo no pasa la RLS de UPDATE.
  const { error } = await createAdminClient().from('tournaments').update({ cover_image_url: url }).in('id', [...evento.torneos])
  return !error
}

/** Sube la foto del organizador a la carpeta del evento. Devuelve su URL pública o null si Storage falló. */
export async function subirFotoDelEvento(eventoId: string, archivo: File, extension: string): Promise<string | null> {
  const admin = createAdminClient()
  const ruta = `${carpetaDelEvento(eventoId)}${Date.now()}.${extension}`
  const { error } = await admin.storage.from(BUCKET_DE_PORTADAS).upload(ruta, archivo, { contentType: archivo.type, cacheControl: '3600', upsert: false })
  if (error) return null
  return admin.storage.from(BUCKET_DE_PORTADAS).getPublicUrl(ruta).data.publicUrl
}
