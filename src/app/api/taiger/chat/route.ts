import Anthropic from '@anthropic-ai/sdk'
import { NextRequest, NextResponse } from 'next/server'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { createClient } from '@/utils/supabase/server'
import { buildContextString } from '@/golf/coach/prompts'
import { buildCoachSystem, buildCoachTools } from '@/golf/coach/build-system'
import { getOnboardingState } from '@/golf/coach/v3/onboarding'
import { getOrCreateActiveSession } from '@/golf/coach/session'
import { buildPlayerContext } from '@/golf/coach/context'
import { runChatStream } from '@/golf/coach/chat-engine'
import { closeExpiredPlans } from '@/golf/coach/plan-lifecycle'
import {
  prepareCoachHistory,
  COACH_MSG_MAX_CHARS,
  COACH_HISTORY_MAX_MESSAGES,
  type ChatMsg,
} from '@/golf/coach/history-window'
import { z } from 'zod'
import { checkRateLimit } from '@/lib/rate-limit'
import { captureError } from '@/lib/error-tracking'
import { canUseCoach } from '@/app/coach/lib/checkCoachAccess'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
// Coach hace tool-calling en loop (rondas, hoyos, comparaciones) + streaming Anthropic.
// 30s mataba la función a mitad de SSE → cliente caía en "Error de conexión" o chat
// se cortaba a mitad de oración. 300s es el default de plataforma Vercel desde 2025.
export const maxDuration = 300

const chatInputSchema = z.object({
  message: z.string().min(1).max(2000).optional(),
  messages: z.array(z.object({
    role: z.string(),
    content: z.string().max(COACH_MSG_MAX_CHARS),
  })).max(COACH_HISTORY_MAX_MESSAGES).optional(),
  // session_id queda como informacion del cliente — el backend siempre append
  // a la sesion primaria del usuario (migration 017).
  session_id: z.string().uuid().optional(),
})

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (!user) {
      // Si Auth no respondió (red, caída de Supabase), no es una sesión vencida:
      // 503 para que el chat ofrezca Reintentar. El 401 manda al login y haría
      // perder la conversación por un tropiezo de un segundo.
      if (isAuthRetryableFetchError(authError)) {
        return NextResponse.json({ error: 'No me pude conectar. Toca reintentar.' }, { status: 503 })
      }
      return NextResponse.json({ error: 'Debes iniciar sesión para continuar' }, { status: 401 })
    }

    // Gate server-side: beta O plan pago (canUseCoach), la misma fuente única que /coach y sus layouts.
    // Sin esto el endpoint se podía llamar directo — y cada mensaje cuesta ~$0.02 USD.
    if (!(await canUseCoach(supabase, user.id))) {
      return NextResponse.json({ error: 'Acceso al coach no habilitado' }, { status: 403 })
    }

    // Rate limit: 30 mensajes por hora por usuario (protege costos Anthropic)
    const rl = checkRateLimit(`chat:${user.id}`, 30, 60 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Demasiados mensajes. Intenta de nuevo en una hora.' }, { status: 429 })
    }

    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: 'Servicio no configurado' }, { status: 503 })
    }

    const rawBody = await req.json().catch(() => null)
    const parsed = chatInputSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Input inválido', details: parsed.error.issues[0]?.message }, { status: 400 })
    }
    const body = parsed.data

    // Build conversation history para multi-turn.
    // Acepta 'messages' (array completo, ideal) o 'message' (string suelto, legacy).
    // El recorte (ventana por presupuesto de tokens + topes) vive en prepareCoachHistory
    // (fuente única compartida con el cliente). Acá solo se filtra por rol.
    let conversation: ChatMsg[] = []
    if (Array.isArray(body.messages) && body.messages.length > 0) {
      const roleFiltered = body.messages.filter(
        (m): m is ChatMsg => m.role === 'user' || m.role === 'assistant',
      )
      conversation = prepareCoachHistory(roleFiltered)
    } else if (body.message && typeof body.message === 'string') {
      conversation = [{ role: 'user', content: body.message }]
    }

    // Claude requiere que el primer mensaje sea del usuario y el ultimo tambien.
    while (conversation.length > 0 && conversation[0].role !== 'user') conversation.shift()
    while (conversation.length > 0 && conversation[conversation.length - 1].role !== 'user') conversation.pop()

    const userMessage = conversation[conversation.length - 1]?.content ?? ''
    if (!userMessage.trim()) {
      return NextResponse.json({ error: 'Mensaje requerido' }, { status: 400 })
    }

    // Lifecycle: cerrar planes vencidos ANTES de armar contexto, para que el coach
    // nunca proponga sobre un plan stale (best-effort, no rompe el chat).
    await closeExpiredPlans(supabase, user.id).catch(() => {})

    // Contexto del jugador: fetch directo (sin HTTP server-to-server, sin .limit).
    const ctx = await buildPlayerContext(supabase, user.id)
    const contextString = buildContextString(ctx)

    // Feature flag cerebro v3 por usuario (profiles.cerebro_v3_enabled).
    // Coach v2 sigue idéntico para todos los demás (rollback seguro).
    let cerebroV3Enabled = false
    try {
      const { data: prof } = await supabase
        .from('profiles')
        .select('cerebro_v3_enabled')
        .eq('id', user.id)
        .maybeSingle()
      cerebroV3Enabled = prof?.cerebro_v3_enabled === true
    } catch (flagErr) {
      // Fail-closed: ante cualquier error, coach v2 sin secciones v3.
      void captureError(flagErr, { context: 'taiger.chat.cerebro_v3_flag', userId: user.id })
      cerebroV3Enabled = false
    }

    // Onboarding: en la 1ª sesión (sin meta ni hechos), el coach entrevista corto
    // antes de avanzar. Solo con el flag; ante error se asume onboarded (sin sección).
    let onboarded = true
    if (cerebroV3Enabled) {
      try {
        const ob = await getOnboardingState(supabase, user.id)
        onboarded = ob.onboarded
      } catch (obErr) {
        void captureError(obErr, { context: 'taiger.chat.onboarding_state', userId: user.id })
      }
    }

    // Armado del system + tools: fuente ÚNICA compartida con el examen (build-system.ts).
    const systemFinal = buildCoachSystem({ contextString, cerebroV3Enabled, onboarded })
    const activeTools = buildCoachTools({ cerebroV3Enabled })
    const anthropic = new Anthropic({ apiKey })

    // Sesion activa pre-fetched: necesario para que save_plan pueda referenciar
    // session_id en coach_plans + coach_events. Backend siempre append a la
    // primaria del usuario (migracion 017).
    const active = await getOrCreateActiveSession(supabase, user.id)

    // Contexto para ejecucion de tools
    const toolCtx = {
      supabase,
      userId: user.id,
      defaultRondaId: null,
      sessionId: active.id,
    }

    const readable = runChatStream({
      anthropic,
      systemFinal,
      activeTools,
      conversation,
      toolCtx,
      supabase,
      userId: user.id,
      sessionId: active.id,
      ctx,
      contextString,
    })

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    })
  } catch (err) {
    void captureError(err, { context: 'taiger.chat.outer' })
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}

