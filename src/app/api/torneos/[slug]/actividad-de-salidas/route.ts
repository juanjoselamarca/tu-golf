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

export const dynamic = 'force-dynamic'

/**
 * Lecturas por organizador y torneo cada 10 min: el panel pide 1 cada 30 s (20); holgura para dos pestañas y
 * reintentos. Por torneo: el que sigue el Ryder y el Padre-Hijo a la vez no se queda sin uno por mirar el otro.
 */
const LECTURAS_POR_VENTANA = 60
const VENTANA_MS = 10 * 60 * 1000

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: HEADERS_PRIVADO_NO_STORE })
    const rl = checkRateLimit(`actividad-de-salidas:${user.id}:${slug}`, LECTURAS_POR_VENTANA, VENTANA_MS)
    if (!rl.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { ...HEADERS_PRIVADO_NO_STORE, ...rateLimitHeaders(rl) } })
    const admin = createAdminClient()
    const { data: t, error } = await admin.from('tournaments').select('id, organizer_id').eq('slug', slug).maybeSingle()
    if (error) throw error
    if (!t) return NextResponse.json({ error: 'tournament_not_found' }, { status: 404, headers: HEADERS_PRIVADO_NO_STORE })
    if ((t as { organizer_id: string | null }).organizer_id !== user.id) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: HEADERS_PRIVADO_NO_STORE })
    }
    const actividad = await leerActividadDeSalidas(admin, (t as { id: string }).id)
    return NextResponse.json(actividad, { headers: HEADERS_PRIVADO_NO_STORE })
  } catch (err) {
    void captureError(err, { context: 'api.torneos.actividad-de-salidas', meta: { slug } })
    return NextResponse.json({ error: 'No se pudo leer cómo van las salidas.' }, { status: 500, headers: HEADERS_PRIVADO_NO_STORE })
  }
}
