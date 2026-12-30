import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { captureError } from '@/lib/error-tracking'
import { HEADERS_PRIVADO_NO_STORE } from '@/lib/api-response'
import { CODIGO_RONDA_VALIDO } from '@/lib/api-en-vivo'
import { handicapsVisiblesParaElVisor } from '@/lib/data/tournaments/vista-publica'
import type { HcpConSesion } from '@/lib/data/ronda-libre-live-api'

// GET /api/ronda-libre/[codigo]/hcp — handicaps de la ronda PARA UN VISOR CON SESIÓN.
//
// Desde el 28-dic (decisión de Juanjo) la ruta pública `/live` ya trae el neto y el HCP de todos: lee el índice del
// perfil con el servicio (`indicesDePerfil`) y publica solo derivados. Esta ruta queda para lo que es del visor: en la
// Timba, su propio hándicap (`handicapsVisiblesParaElVisor`); en el resto, confirma que hay sesión (guardar en el
// historial) y no pisa los mapas públicos (`useRondaLibreLive`). Lee con el cliente de la sesión (RLS: `profiles`
// legible por authenticated) y sin fallar cerrado en los ratings. Privada y no-store: nunca al CDN. El cliente la pide UNA vez por carga (y si cambia la lista de jugadores); la vuelve a pedir con backoff si
// falla o si viene con `escalaDelHcpSinLeer` (la columna HCP de una copa de 9 quedó a 18).

export const dynamic = 'force-dynamic'

const PRIVADO = HEADERS_PRIVADO_NO_STORE

export async function GET(_req: Request, props: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await props.params
  if (!CODIGO_RONDA_VALIDO.test(codigo)) return NextResponse.json({ error: 'No encontrada' }, { status: 404, headers: PRIVADO })
  try {
    const supabase = await createClient()
    // getClaims: verifica el JWT en local (prod firma ES256) y, si venció, lo refresca
    // y @supabase/ssr escribe la cookie nueva (esta ruta sale antes del middleware).
    const { data: sesion } = await supabase.auth.getClaims()
    if (!sesion?.claims?.sub) return NextResponse.json({ error: 'Requiere sesión' }, { status: 401, headers: PRIVADO })
    // Sesión verificada arriba: el cliente de la sesión SÍ lee `profiles` (RLS authenticated).
    const res = await cargarRondaLibreEnVivo(supabase, codigo, leerIndicesDelCliente(supabase), { respuestaPublica: false })
    if (res.status === 'not_found') return NextResponse.json({ error: 'No encontrada' }, { status: 404, headers: PRIVADO })
    if (res.status !== 'ok') return NextResponse.json({ error: 'No disponible' }, { status: 503, headers: PRIVADO })
    const { courseHcpMap, courseHcpCompletoMap, displayHcpMap, sinIndice } = res
    // Timba libre: solo las entradas del propio visor (decisión 27-oct; regla en `handicapsVisiblesParaElVisor`).
    // Contrato de la respuesta = `HcpConSesion`, el mismo tipo con que la lee el cliente (loadHcpConSesion).
    const visibles: HcpConSesion = handicapsVisiblesParaElVisor({
      courseHcpMap,
      courseHcpCompletoMap,
      displayHcpMap,
      sinIndice,
      handicapPorJugador: Object.fromEntries(res.ronda.ronda_libre_jugadores.map(j => [j.id, j.handicap ?? null])),
      handicapPorEquipo: Object.fromEntries(res.equipos.map(e => [e.id, e.handicap_equipo ?? null])),
      handicapJuegoPorEquipo: Object.fromEntries(res.equipos.map(e => [e.id, e.handicap_equipo_juego ?? null])),
      // La escala del HCP visible no se pudo leer (falla permanente): los datos sirven para el neto, pero el cliente
      // tiene que saber que la columna HCP quedó a 18 para releer (Fable #1031, 3ª vuelta).
      escalaDelHcpSinLeer: res.escalaDelHcpSinLeer === true,
    }, res.ronda, sesion.claims.sub)
    return NextResponse.json(visibles, { headers: PRIVADO })
  } catch (err) {
    void captureError(err, { context: 'api.ronda-libre.hcp', meta: { codigo } })
    return NextResponse.json({ error: 'Algo salió mal' }, { status: 500, headers: PRIVADO })
  }
}
