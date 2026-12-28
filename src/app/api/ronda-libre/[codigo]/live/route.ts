import { NextResponse } from 'next/server'
import { createAnonClient } from '@/utils/supabase/anon'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import { indicesDePerfil } from '@/lib/data/indices-de-perfil'
import { datosRondaLibrePublicos } from '@/lib/data/tournaments/vista-publica'
import { captureError } from '@/lib/error-tracking'
import { HEADERS_PRIVADO_NO_STORE } from '@/lib/api-response'
import { CODIGO_RONDA_VALIDO, HEADERS_EN_VIVO_CDN, HEADERS_EN_VIVO_NO_ENCONTRADA, rechazarQueryString } from '@/lib/api-en-vivo'

// GET /api/ronda-libre/[codigo]/live — datos de la vista en vivo de una ronda libre.
//
// Reemplaza a Supabase Realtime (incidente torneo Los Leones 04-oct-2026: cada
// arranque del tenant de Realtime hacía DDL → PostgREST recargaba su schema cache
// → con la base cargada la recarga caía por statement timeout → API caída). Los
// espectadores hacen polling a ESTA ruta y el CDN de Vercel colapsa las consultas:
// M espectadores ≈ 1 armado por ronda cada 10 s.
//
// Para que el CDN pueda colapsar, la respuesta NO depende de quién pregunta:
// cliente anónimo sin cookies (`createAnonClient`) y el navegador pide con
// `credentials: 'omit'`. Las tablas de la ronda se leen con el cliente anónimo (RLS de lectura pública).
// Decisión de Juanjo (28-dic): el espectador sin cuenta ve TODO, neto incluido; la cuenta es para crear y anotar.
// El índice de quien no lo fijó en la tarjeta se lee con `indicesDePerfil` (servicio, solo `id, indice`) y entra
// solo al cálculo: de él viajan derivados (lo que puntúa, el HCP de la columna), nunca ese índice ni otras columnas
// del perfil. El hándicap anotado en la tarjeta (tipeado o de la inscripción) sí viaja, como siempre.
// Si esa lectura falla, la carga da error → 503 no-store (nunca un índice 0). Regla de qué viaja:
// `datosRondaLibrePublicos` (vista-publica.ts); la Timba sigue sin publicar hándicaps.

export const dynamic = 'force-dynamic'

export async function GET(req: Request, props: { params: Promise<{ codigo: string }> }) {
  const conQuery = rechazarQueryString(req)
  if (conQuery) return conQuery
  const { codigo } = await props.params
  if (!CODIGO_RONDA_VALIDO.test(codigo)) {
    return NextResponse.json({ error: 'No encontrada' }, { status: 404, headers: HEADERS_EN_VIVO_NO_ENCONTRADA })
  }
  try {
    const res = await cargarRondaLibreEnVivo(createAnonClient(), codigo, indicesDePerfil, { respuestaPublica: true })
    if (res.status === 'ok') {
      const { ronda, parMap, siMap, courseHcpMap, courseHcpCompletoMap, displayHcpMap, sinIndice, equipos, vista } = datosRondaLibrePublicos(res)
      // `torneo`: formato, estado y hoyos del torneo (columnas públicas); no despeja el hándicap de nadie. `undefined` =
      // no se pudo leer: la clave no viaja (el visor conserva el último bueno) y la respuesta NO queda en el CDN: un
      // visor nuevo no debe ver ~40 s el neto por SI de una copa en juego; el próximo poll reintenta contra la base.
      // `netoPublicoSinLeer`: el neto salió solo bruto por una falla permanente; tampoco queda en el CDN.
      return NextResponse.json(
        { ronda, parMap, siMap, courseHcpMap, courseHcpCompletoMap, displayHcpMap, sinIndice, equipos, vista, torneo: res.torneo },
        { headers: res.torneo === undefined || res.escalaDelHcpSinLeer || res.netoPublicoSinLeer ? HEADERS_PRIVADO_NO_STORE : HEADERS_EN_VIVO_CDN },
      )
    }
    if (res.status === 'not_found') {
      return NextResponse.json({ error: 'No encontrada' }, { status: 404, headers: HEADERS_EN_VIVO_NO_ENCONTRADA })
    }
    // transient / error: nunca al CDN (el próximo poll reintenta contra la base).
    return NextResponse.json({ error: 'No disponible. Reintentando.' }, { status: 503, headers: HEADERS_PRIVADO_NO_STORE })
  } catch (err) {
    void captureError(err, { context: 'api.ronda-libre.live', meta: { codigo } })
    return NextResponse.json({ error: 'Algo salió mal. Intenta de nuevo.' }, { status: 500, headers: HEADERS_PRIVADO_NO_STORE })
  }
}
