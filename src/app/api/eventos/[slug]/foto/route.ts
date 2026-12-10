import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { captureError } from '@/lib/error-tracking'
import { MIME_DE_PORTADA, sniffImageMagic } from '@/lib/images/sniff-image'
import { AVISO_FOTO_NO_SE_ACHICA, MAX_BYTES_FOTO_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'
import { eventoQueEdita, fotoPermitida, guardarFotoDelEvento, limpiarFotosDelEvento, subirFotoDelEvento } from '@/lib/data/foto-del-evento'

export const dynamic = 'force-dynamic'

/** El evento que edita quien llama, o la respuesta de error. */
async function eventoDeLaLlamada(slug: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'No autenticado' }, { status: 401 }) }
  const evento = await eventoQueEdita(supabase, slug, user.id)
  if (!evento) return { error: NextResponse.json({ error: 'Sin permisos sobre este evento' }, { status: 403 }) }
  return { evento, userId: user.id }
}

/**
 * POST /api/eventos/[slug]/foto — sube la foto del organizador (multipart, campo `file`) a la carpeta del evento y
 * devuelve su URL. NO la guarda: la guarda el PUT cuando toca «Guardar foto» (igual que la portada del borrador).
 */
export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  try {
    const r = await eventoDeLaLlamada(slug)
    if ('error' in r) return r.error
    // Cada subida deja un archivo en Storage (upsert: false): con tope, una sesión no llena el bucket.
    const rl = checkRateLimit(`evento-foto:${r.userId}`, 10, 60 * 60 * 1000)
    if (!rl.allowed) return NextResponse.json({ error: 'Demasiados intentos. Intenta más tarde.' }, { status: 429, headers: rateLimitHeaders(rl) })
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) return NextResponse.json({ error: 'Falta la foto.' }, { status: 400 })
    if (!MIME_DE_PORTADA.has(file.type)) return NextResponse.json({ error: 'Sube una foto JPG, PNG o WebP.' }, { status: 400 })
    // Llega ya achicada del teléfono; el tope es el del bucket (más arriba Vercel ni la deja pasar).
    if (file.size > MAX_BYTES_FOTO_DE_PORTADA) return NextResponse.json({ error: AVISO_FOTO_NO_SE_ACHICA }, { status: 400 })
    const tipo = await sniffImageMagic(file)
    if (!tipo) return NextResponse.json({ error: 'Ese archivo no es una foto JPG, PNG o WebP.' }, { status: 400 })
    const url = await subirFotoDelEvento(r.evento.id, file, tipo === 'jpeg' ? 'jpg' : tipo)
    if (!url) {
      await captureError(new Error('storage upload'), { context: 'evento.foto.subir', meta: { slug, size: file.size } })
      return NextResponse.json({ error: 'No se pudo subir la foto.' }, { status: 500 })
    }
    // Una subida anterior que no se guardó queda sin uso: se va. Quedan la guardada en cada torneo y esta.
    await limpiarFotosDelEvento(r.evento.id, [...r.evento.guardadas, url], process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
    return NextResponse.json({ ok: true, url })
  } catch (error) {
    await captureError(error, { context: 'evento.foto.subir', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo subir la foto.' }, { status: 500 })
  }
}

/** PUT /api/eventos/[slug]/foto — guarda `{ url }` (galería, la subida o null para volver a la de cancha). */
export async function PUT(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  try {
    const r = await eventoDeLaLlamada(slug)
    if ('error' in r) return r.error
    const body = (await req.json().catch(() => null)) as { url?: unknown } | null
    const url = body?.url === null ? null : typeof body?.url === 'string' ? body.url : undefined
    if (url === undefined || !fotoPermitida(url, r.evento.id, process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')) {
      return NextResponse.json({ error: 'Esa foto no se puede usar.' }, { status: 400 })
    }
    if (!(await guardarFotoDelEvento(r.evento, url))) {
      await captureError(new Error('update cover_image_url'), { context: 'evento.foto.guardar', meta: { slug } })
      return NextResponse.json({ error: 'No se pudo guardar la foto.' }, { status: 500 })
    }
    // Guardada: la reemplazada y las subidas que no se usaron se van de Storage.
    await limpiarFotosDelEvento(r.evento.id, [url], process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
    return NextResponse.json({ ok: true, url })
  } catch (error) {
    await captureError(error, { context: 'evento.foto.guardar', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo guardar la foto.' }, { status: 500 })
  }
}
