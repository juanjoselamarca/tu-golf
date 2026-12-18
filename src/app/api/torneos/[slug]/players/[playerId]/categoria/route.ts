// src/app/api/torneos/[slug]/players/[playerId]/categoria/route.ts
//
// PUT — El organizador cambia la categoría de un inscrito desde el panel. En una copa (LB Open) la categoría es el
// lado del jugador (Junior/Senior): quien se inscribió por link llega sin categoría y la copa no tiene marcador.
// Body: `{ category_id }` (uuid de una categoría del torneo, o null para quitarla).
//
// Auth y tope: `torneoDelOrganizador` (sesión + players.manage, como las demás rutas de inscritos). Con el torneo
// cerrado no se cambia: la copa lee el lado en vivo y movería puntos ya jugados. Escribe con service role
// (`asignarCategoriaInscrito`) y después alinea el tee de su tarjeta y re-fija la tabla de SI, porque la categoría
// también define el tee por defecto. En juego nunca lo deja sin tee: si el equipo nuevo no trae uno que le calce, se le
// fija el que venía jugando (respuesta `teeFijado`).

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { torneoDelOrganizador } from '@/lib/api/gestion-en-juego'
import { isUuid } from '@/lib/uuid'
import { torneoAdmiteCambiosDeInscritos } from '@/golf/tournament-status'
import { asignarCategoriaInscrito } from '@/lib/data/tournaments/categoria-inscrito'
import { alinearTeeYRefijarDelInscrito, avisoDeTablaDeSi } from '@/lib/data/tournaments/tabla-si-del-match'

export const dynamic = 'force-dynamic'

const NO_ENCONTRADO = 'Jugador no encontrado en este torneo'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; playerId: string }> },
) {
  const { slug, playerId } = await params
  if (!isUuid(playerId)) return NextResponse.json({ error: NO_ENCONTRADO }, { status: 404 })

  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  let categoryId: string | null
  try {
    const body = (await request.json()) as unknown
    const v = body && typeof body === 'object' && 'category_id' in body ? (body as { category_id: unknown }).category_id : undefined
    if (v !== null && !(typeof v === 'string' && isUuid(v))) throw new Error('body')
    categoryId = v
  } catch {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  }

  const auth = await torneoDelOrganizador(slug, user, 'players.manage')
  if (!auth.ok) return auth.respuesta
  const { svc, torneo } = auth
  if (!torneoAdmiteCambiosDeInscritos(torneo.status)) {
    return NextResponse.json({ error: 'El torneo está cerrado: la categoría ya no se puede cambiar.' }, { status: 409 })
  }

  const res = await asignarCategoriaInscrito(svc, torneo.id, playerId, categoryId)
  if (typeof res === 'object') {
    // En juego, el equipo nuevo lo dejaba sin tee: se le fijó el que venía jugando. La tarjeta ya lo tiene; igual se
    // alinea y se re-fija la tabla de SI por si su género o su carta cambiaron con la categoría.
    const tabla = await alinearTeeYRefijarDelInscrito(svc, playerId)
    return NextResponse.json({ ok: true, teeFijado: res.teeFijado, ...avisoDeTablaDeSi(tabla) })
  }
  if (res === 'ok' || res === 'ok_tee_sugerido') {
    // La categoría es un eslabón del tee (`categories.default_tee_color`): sin tee propio, el jugador puede cambiar
    // de tee y de género, y con eso la tabla de SI de su match. En juego, igual que al cambiar el tee (LB-24).
    const tabla = await alinearTeeYRefijarDelInscrito(svc, playerId)
    // `teeVuelveASugerido`: su tee confirmado era el del equipo anterior y quedó en null; el panel lo refleja.
    return NextResponse.json({ ok: true, ...(res === 'ok_tee_sugerido' ? { teeVuelveASugerido: true } : {}), ...avisoDeTablaDeSi(tabla) })
  }
  if (res === 'no_inscrito') return NextResponse.json({ error: NO_ENCONTRADO }, { status: 404 })
  if (res === 'categoria_ajena') return NextResponse.json({ error: 'Esa categoría no es de este torneo' }, { status: 409 })
  return NextResponse.json({ error: 'No se pudo guardar la categoría. Intenta de nuevo.' }, { status: 500 })
}
