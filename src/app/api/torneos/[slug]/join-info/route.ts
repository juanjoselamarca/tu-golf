import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { getTeesElegiblesDelTorneo } from '@/lib/data/course-tees'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { tournamentCapacity, type CapacityInfo } from '@/lib/data/tournaments/enrollPlayer'
import { fetchJoinInfo, fetchJoinInfoPublica, FICHA_EN_BORRADOR } from '@/lib/data/tournaments/joinFlow'
import { comiteQueInscribe } from '@/lib/data/torneos-dos-formatos'
import { leerDatosDeLaInvitacion } from '@/lib/data/tournaments/datos-de-la-invitacion'

export const dynamic = 'force-dynamic'

/**
 * La ficha no es visible para quien abre el link: ¿es un borrador (200 `{ estado: 'borrador' }`, sin datos del
 * torneo) o de verdad no existe (404)? LB-13: el link compartido antes de abrir inscripciones decía «no existe».
 */
function respuestaSinFicha(resultado: typeof FICHA_EN_BORRADOR | null): NextResponse {
  if (resultado === FICHA_EN_BORRADOR) return NextResponse.json({ estado: FICHA_EN_BORRADOR })
  return NextResponse.json({ error: 'not_found' }, { status: 404 })
}

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const admin = createAdminClient()

  // Authenticated → full info (profile + alreadyRegistered)
  if (user) {
    let info: Awaited<ReturnType<typeof fetchJoinInfo>>
    try {
      info = await fetchJoinInfo(admin, params.slug, user.id)
    } catch (e) {
      // La base no respondió: 500 reintentable (la pantalla ofrece «Reintentar»), nunca «sin perfil» ni «no inscrito».
      void captureError(e, { context: 'join-info', level: 'error' })
      return NextResponse.json({ error: 'lookup_failed' }, { status: 500 })
    }
    if (!info || info === FICHA_EN_BORRADOR) return respuestaSinFicha(info)
    // Quien organiza (dueño o miembro) y abre el link de su borrador recibe la salida al panel, no «el organizador todavía…».
    // `comite`: torneo de un evento, inscribe el comité (la pantalla no ofrece inscribirse; el servidor tampoco lo deja).
    // `invitacion`: quién organiza y los equipos de la copa (no falla: lo que no se lee va en null).
    const [comite, invitacion] = await Promise.all([
      comiteQueInscribe(admin, info.tournament.id),
      leerDatosDeLaInvitacion(admin, info.tournament),
    ])
    return NextResponse.json({ ...info, authenticated: true, comite, invitacion })
  }

  // Unauthenticated → public tournament info (no redirect, no 401) + cupo,
  // para que la pantalla no ofrezca un formulario que el backend va a rechazar.
  const tournament = await fetchJoinInfoPublica(admin, params.slug)
  if (!tournament || tournament === FICHA_EN_BORRADOR) return respuestaSinFicha(tournament)
  let capacity: CapacityInfo
  try {
    capacity = await tournamentCapacity(admin, tournament.id)
  } catch (e) {
    // El cupo no se pudo leer: 500 reintentable, igual que la rama con sesión (nunca «cupo libre» inventado).
    void captureError(e, { context: 'join-info.publica', level: 'error' })
    return NextResponse.json({ error: 'lookup_failed' }, { status: 500 })
  }

  // El tee es opcional: si no se pudo leer, el formulario sale sin ese campo (no se le cierra la puerta al invitado).
  // `teesNoLeidos` deja que el cliente se lo avise al inscribirlo.
  let courseTees: CourseTeeRow[] = []
  let teesNoLeidos = false
  try {
    courseTees = await getTeesElegiblesDelTorneo(admin, tournament.course_id)
  } catch (e) {
    teesNoLeidos = true
    void captureError(e, { context: 'join-info.tees', level: 'error', meta: { tournamentId: tournament.id } })
  }

  const [comite, invitacion] = await Promise.all([
    comiteQueInscribe(admin, tournament.id),
    leerDatosDeLaInvitacion(admin, tournament),
  ])
  return NextResponse.json({
    tournament,
    comite,
    invitacion,
    courseTees,
    ...(teesNoLeidos ? { teesNoLeidos } : {}),
    profile: null,
    alreadyRegistered: false,
    authenticated: false,
    capacity,
  })
}
