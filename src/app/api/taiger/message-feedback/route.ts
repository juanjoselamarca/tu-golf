import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/utils/supabase/server'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
export const dynamic = 'force-dynamic'

const msgFeedbackSchema = z.object({
  session_id: z.string().uuid(),
  message_key: z.string().min(1).max(64),
  vote: z.number().int().refine((v) => [-1, 0, 1].includes(v), 'vote debe ser -1, 0 o 1'),
})

/**
 * Voto 👍/👎 por mensaje del coach (PR2, enmienda E2). NO reusa /api/taiger/feedback
 * (estrellas 1-5 por sesión, semántica distinta consumida por dashboards). Escribe
 * en taiger_message_feedback (-1/+1 por message_index).
 *
 * vote ∈ {-1, 1} → upsert (toggle / cambio de voto). vote === 0 → borra el voto.
 * `message_key` es el hash del contenido del mensaje (lo calcula el cliente):
 * identidad estable del mensaje, resistente al reslicing del backend. El server
 * lo trata como string opaco. Verifica que la sesión sea del usuario antes de
 * escribir (mismo patrón que /feedback): RLS cubre user_id, pero la pertenencia
 * de la sesión es app-level.
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Debes iniciar sesión para continuar' }, { status: 401 })

    const rl = checkRateLimit(`taiger-msg-feedback:${user.id}`, 30, 60 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Demasiados intentos. Intenta de nuevo más tarde.' },
        { status: 429, headers: rateLimitHeaders(rl) },
      )
    }

    const rawBody = await req.json().catch(() => null)
    const parsed = msgFeedbackSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Datos inválidos' },
        { status: 400 },
      )
    }
    const { session_id, message_key, vote } = parsed.data

    // La sesión debe pertenecer al usuario (RLS valida user_id, no la sesión).
    const { data: session } = await supabase
      .from('taiger_sessions')
      .select('id')
      .eq('id', session_id)
      .eq('user_id', user.id)
      .single()

    if (!session) {
      return NextResponse.json({ error: 'Sesión no encontrada' }, { status: 404 })
    }

    if (vote === 0) {
      // Toggle off: el usuario retira su voto.
      const { error: delError } = await supabase
        .from('taiger_message_feedback')
        .delete()
        .eq('session_id', session_id)
        .eq('message_key', message_key)
        .eq('user_id', user.id)

      if (delError) {
        captureError(delError, { context: 'taiger/message-feedback', meta: { op: 'delete' } })
        return NextResponse.json({ error: 'Error al guardar feedback' }, { status: 500 })
      }
      return NextResponse.json({ success: true, vote: 0 })
    }

    // Upsert sobre la constraint COMPLETA (session_id, message_key): registra o
    // cambia el voto. updated_at se refresca explícitamente (no hay trigger).
    const { error: upsertError } = await supabase
      .from('taiger_message_feedback')
      .upsert(
        {
          session_id,
          user_id: user.id,
          message_key,
          vote,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'session_id,message_key' },
      )

    if (upsertError) {
      captureError(upsertError, { context: 'taiger/message-feedback', meta: { op: 'upsert' } })
      return NextResponse.json({ error: 'Error al guardar feedback' }, { status: 500 })
    }

    return NextResponse.json({ success: true, vote })
  } catch (err) {
    captureError(err, { context: 'taiger/message-feedback', meta: { op: 'handler' } })
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
