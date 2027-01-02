import { NextResponse } from 'next/server'
import { HEADERS_PRIVADO_NO_STORE } from '@/lib/api-response'
import { pantallaDeNuevaRonda } from '@/lib/data/interruptores'

// GET /api/ronda-libre/pantalla — qué pantalla de «Nueva ronda» está abierta (`src/lib/interruptores.ts`). Sin sesión
// propia: el valor es el mismo para todos y no dice nada de nadie. Sin caché: se pide una vez al abrir la pantalla (una
// lectura por clave primaria) y apagarla tiene que valer desde la próxima apertura, no cuando venza una copia.

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json({ pantalla: await pantallaDeNuevaRonda() }, { headers: HEADERS_PRIVADO_NO_STORE })
}
