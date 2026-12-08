import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { gwiDeTorneo } from '@/lib/data/gwi-torneo'
import { captureError } from '@/lib/error-tracking'
import { HEADERS_PRIVADO_NO_STORE } from '@/lib/api-response'
import { TournamentAccessReadError } from '@/lib/data/tournaments/access'
import { getViewerTournamentAccess } from '@/lib/data/tournaments/viewer-access'
import { accessUnavailable } from '@/lib/api/tournament-access'

export const dynamic = 'force-dynamic'

// La respuesta depende de quién pregunta (participante vs espectador): NUNCA en
// el CDN. Igual, el GWI se calcula aquí y al cliente sólo viaja el resultado
// público (`GWIResponse`): historial y patrones de cada jugador no salen del server.
const PRIVADO = HEADERS_PRIVADO_NO_STORE

export async function GET(_req: Request, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  try {
    const supabase = await createClient()
    // Quien pregunta (anónimo = null): decide qué filas ve completas (la suya)
    // y cuáles enmascaradas (máscara por visor, `publicarResultadoGWI`).
    const { data: { user } } = await supabase.auth.getUser()
    const gwi = await gwiDeTorneo(supabase, slug, user?.id ?? null, getViewerTournamentAccess)
    if (!gwi) return NextResponse.json({ error: 'No encontrado' }, { status: 404, headers: PRIVADO })
    return NextResponse.json(gwi, { headers: PRIVADO })
  } catch (err) {
    if (err instanceof TournamentAccessReadError) return accessUnavailable(err, 'api.gwi.torneo.acceso', PRIVADO)
    void captureError(err, { context: 'api.gwi.torneo', meta: { slug } })
    return NextResponse.json({ error: 'Algo salió mal. Intenta de nuevo.' }, { status: 500, headers: PRIVADO })
  }
}
