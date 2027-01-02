import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { isAdmin } from '@/lib/admin'
import { HEADERS_PRIVADO_NO_STORE } from '@/lib/api-response'
import { guardarInterruptor, leerInterruptor } from '@/lib/data/interruptores'
import { esTablaAusente, type ErrorPg } from '@/lib/data/pg-errors'
import { captureError } from '@/lib/error-tracking'
import {
  CLAVE_PANTALLA_NUEVA_RONDA, esClaveDeInterruptor, esValorDeInterruptor, pantallaHabilitada, pantallaOApagado,
} from '@/lib/interruptores'

// Interruptores de runtime (`src/lib/interruptores.ts`), solo admin. GET: los valores puestos. POST { clave, valor }.

export const dynamic = 'force-dynamic'

/** El id del admin de la sesión, o `null`. */
async function adminDeLaSesion(): Promise<string | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user && (await isAdmin(user.id, supabase)) ? user.id : null
}

const sinPermiso = () => NextResponse.json({ error: 'No tienes permisos para acceder a este recurso' }, { status: 403 })

function respuestaDeFalla(err: unknown, context: string) {
  if (esTablaAusente(err as ErrorPg)) return NextResponse.json({ error: 'Falta aprobar la migración.' }, { status: 503 })
  void captureError(err, { context })
  return NextResponse.json({ error: 'Error al procesar la solicitud. Intenta de nuevo.' }, { status: 500 })
}

export async function GET() {
  if (!(await adminDeLaSesion())) return sinPermiso()
  try {
    const pantalla = pantallaOApagado(await leerInterruptor(CLAVE_PANTALLA_NUEVA_RONDA))
    return NextResponse.json({ [CLAVE_PANTALLA_NUEVA_RONDA]: pantalla }, { headers: HEADERS_PRIVADO_NO_STORE })
  } catch (err) {
    return respuestaDeFalla(err, 'admin.interruptores.leer')
  }
}

export async function POST(request: Request) {
  const adminId = await adminDeLaSesion()
  if (!adminId) return sinPermiso()

  const body = (await request.json().catch(() => null)) as { clave?: unknown; valor?: unknown } | null
  const clave = body?.clave
  const valor = body?.valor
  if (!esClaveDeInterruptor(clave) || !esValorDeInterruptor(clave, valor)) {
    return NextResponse.json({ error: 'Interruptor o valor desconocido' }, { status: 400 })
  }
  if (clave === CLAVE_PANTALLA_NUEVA_RONDA && !pantallaHabilitada(valor)) {
    return NextResponse.json({ error: 'La pantalla de dos pasos no está completa: aún no se puede abrir para todos.' }, { status: 400 })
  }

  try {
    await guardarInterruptor(clave, valor)
  } catch (err) {
    return respuestaDeFalla(err, 'admin.interruptores.guardar')
  }

  // Registro de quién lo cambió, como las demás acciones de admin. Si falla, el cambio ya quedó hecho.
  const { error } = await createAdminClient().from('analytics_events').insert({
    event_type: 'admin_action',
    user_id: adminId,
    event_data: { action: 'cambiar_interruptor', entity: 'interruptores', details: { clave, valor } },
  })
  if (error) void captureError(error, { context: 'admin.interruptores.registro', level: 'warning' })

  return NextResponse.json({ clave, valor })
}
