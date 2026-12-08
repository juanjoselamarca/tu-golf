// src/app/api/torneos/[slug]/actividad-de-salidas/route.ts
//
// GET → `ActividadDeSalidas` (lib/data/tournaments/actividad-de-salidas.ts): cuánto lleva cada tarjeta de grupo y cuándo
// se guardó algo por última vez. Solo el ORGANIZADOR del torneo; lo pide la «torre de control» del panel (pestaña En
// juego) cada 30 s con la pestaña visible. Privada y sin caché (lleva la hora del servidor). Service role: `updated_at`
// no tiene grant de lectura para la sesión del navegador.

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { HEADERS_PRIVADO_NO_STORE } from '@/lib/api-response'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { leerActividadDeSalidas } from '@/lib/data/tournaments/actividad-de-salidas'
import { denyWithoutPermission } from '@/lib/api/tournament-access'

export const dynamic = 'force-dynamic'

/**
 * Lecturas por organizador y torneo cada 10 min: el panel pide 1 cada 30 s (20); holgura para dos pestañas y
 * reintentos. Por torneo (su id, ya autorizado): el que sigue el Ryder y el Padre-Hijo a la vez no se queda sin uno
 * por mirar el otro.
 */
const LECTURAS_POR_VENTANA = 60
/**
 * Tope por usuario, ANTES de leer la base: con slugs inventados nadie abre cubos sin fin ni consultas gratis. Holgado:
 * tres torneos seguidos a la vez caben.
 */
const LECTURAS_POR_USUARIO = 3 * LECTURAS_POR_VENTANA
const VENTANA_MS = 10 * 60 * 1000

const limitado = (rl: ReturnType<typeof checkRateLimit>) =>
  NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { ...HEADERS_PRIVADO_NO_STORE, ...rateLimitHeaders(rl) } })

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: HEADERS_PRIVADO_NO_STORE })
    const porUsuario = checkRateLimit(`actividad-de-salidas:${user.id}`, LECTURAS_POR_USUARIO, VENTANA_MS)
    if (!porUsuario.allowed) return limitado(porUsuario)
    const admin = createAdminClient()
    const { data: t, error } = await admin.from('tournaments').select('id, organizer_id').eq('slug', slug).maybeSingle()
    if (error) throw error
    if (!t) return NextResponse.json({ error: 'tournament_not_found' }, { status: 404, headers: HEADERS_PRIVADO_NO_STORE })
    const denied = await denyWithoutPermission(admin, t as { id: string }, user.id, 'tournament.view', {
      context: 'api.actividad-de-salidas.access',
      headers: HEADERS_PRIVADO_NO_STORE,
    })
    if (denied) return denied
    const torneoId = (t as { id: string }).id
    const porTorneo = checkRateLimit(`actividad-de-salidas:${user.id}:${torneoId}`, LECTURAS_POR_VENTANA, VENTANA_MS)
    if (!porTorneo.allowed) return limitado(porTorneo)
    const actividad = await leerActividadDeSalidas(admin, torneoId)
    return NextResponse.json(actividad, { headers: HEADERS_PRIVADO_NO_STORE })
  } catch (err) {
    void captureError(err, { context: 'api.torneos.actividad-de-salidas', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo leer cómo van las salidas.' }, { status: 500, headers: HEADERS_PRIVADO_NO_STORE })
  }
}
