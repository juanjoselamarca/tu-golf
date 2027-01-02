import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { HEADERS_PRIVADO_NO_STORE } from '@/lib/api-response'
import { pantallaDeNuevaRonda } from '@/lib/data/interruptores'
import { captureError } from '@/lib/error-tracking'
import type { PantallaDeNuevaRonda } from '@/lib/interruptores'

// GET /api/ronda-libre/pantalla — qué pantalla de «Nueva ronda» está abierta (`src/lib/interruptores.ts`). Pide sesión,
// igual que la página que la consulta. Falla CERRADO: sin sesión o con error, `apagado`. Sin caché: se pide una vez al
// abrir la pantalla (una lectura por clave primaria) y apagarla tiene que valer desde la próxima apertura.

export const dynamic = 'force-dynamic'

const responder = (pantalla: PantallaDeNuevaRonda) =>
  NextResponse.json({ pantalla }, { headers: HEADERS_PRIVADO_NO_STORE })

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: sesion } = await supabase.auth.getClaims()
    if (!sesion?.claims?.sub) return NextResponse.json({ pantalla: 'apagado' }, { status: 401, headers: HEADERS_PRIVADO_NO_STORE })
    return responder(await pantallaDeNuevaRonda())
  } catch (err) {
    void captureError(err, { context: 'ronda-libre.pantalla', level: 'warning' })
    return responder('apagado')
  }
}
