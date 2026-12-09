// src/app/torneo/[slug]/en-vivo/page.tsx
// Server component: render inicial. Ruta PÚBLICA de solo lectura (LB-14: el espectador del
// LB Open entra por link o QR, sin cuenta). Lo que ve cada visor lo decide la regla canónica
// (`vistaPublica` + `torneoPublicaNetoCompleto`); el polling del anónimo va a la ruta
// cacheable `/live` (CDN), no pesa sobre Supabase. No es PRO (decisión 24-nov-2026).
// El Modo TV (/torneo/[slug]/tv) sí sigue siendo PRO. Los datos salen de la
// fuente única `armarTorneoEnVivo` (la misma que la ruta pública cacheable
// `/api/torneo/[slug]/live`, de la que LiveView se actualiza por polling).

import { createClient } from '@/utils/supabase/server'
import { notFound } from 'next/navigation'
import LiveView from './LiveView'
import EnVivoDesdeLive from './EnVivoDesdeLive'
import { captureError } from '@/lib/error-tracking'
import { viewerCanOrFalse } from '@/lib/data/tournaments/viewer-access'
import { armarTorneoEnVivo, fetchTorneoEnVivoRow } from '@/lib/data/tournaments/en-vivo'
import { SLUG_TORNEO_VALIDO } from '@/lib/data/tournaments/en-vivo-servidor'
import { indicesDePerfil } from '@/lib/data/indices-de-perfil'
import { nombresDePerfil } from '@/lib/data/nombres-de-perfil'
import { fetchEventoDelEnVivo, type EventoDelEnVivoConTorneos } from '@/lib/data/torneos-dos-formatos'
import { fetchPantallasQueAnotaEnElEvento } from '@/lib/data/tournaments/pantallas-del-anotador'
import { siguientePasoDelAnotador, type SiguientePasoDelAnotador } from '@/lib/torneo/siguiente-del-anotador'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PARAM_MATCH_DE_LA_COPA, PARAM_TARJETA_DEL_MATCH, tarjetaPedidaDelMatch } from '@/lib/torneo/match-en-la-copa'

export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ slug: string }>
  /** `?match=<grupo>` (LB-I): el match de la copa que llega abierto; la copa valida que exista. */
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

export default async function LivePage(props: PageProps) {
  const { slug } = await props.params
  const params = await props.searchParams
  const pedido = params?.[PARAM_MATCH_DE_LA_COPA]
  const matchAbierto = typeof pedido === 'string' ? pedido : null
  // «Ver la tarjeta» en ese match: solo con el código que trae la URL de quien la anotó.
  const tarjetaDelMatch = matchAbierto ? tarjetaPedidaDelMatch(params?.[PARAM_TARJETA_DEL_MATCH]) : null
  // Un slug con caracteres que ningún torneo tiene (#, ?, mayúsculas…) es 404 sin
  // consultar la base ni armar un next raro hacia el login. Misma regla que /live y /neto.
  if (!SLUG_TORNEO_VALIDO.test(slug)) notFound()
  const supabase = await createClient()

  // Un slug inexistente (o no público) es 404.
  const row = await fetchTorneoEnVivoRow(supabase, slug)
  if (!row) notFound()

  // Ruta pública: getUser() (no getPageUser). Sin sesión se arma la vista del anónimo.
  // El evento de dos formatos (LB Open): cabecera del evento y pestañas entre sus dos torneos. Sin evento, null.
  const [{ data: { user } }, evento] = await Promise.all([
    supabase.auth.getUser(),
    fetchEventoDelEnVivo(supabase as unknown as SupabaseClient, row.id),
  ])
  // Owner or admin; a failed read shows the player's view (the public page never fails for this).
  // En un evento, quien anota ve su siguiente tarjeta (o «Volver al evento» si viene de finalizar la última).
  const vieneDeFinalizar = tarjetaPedidaDelMatch(params?.[PARAM_TARJETA_DEL_MATCH]) != null
  const [esOrganizador, siguientePaso] = await Promise.all([
    viewerCanOrFalse(row, user?.id, 'tournament.view', 'torneo.en-vivo.acceso'),
    user && evento ? siguientePasoEnElEvento(supabase, user.id, evento, slug, vieneDeFinalizar) : null,
  ])

  // Índices: lectura canónica de #509 (servicio; solo entra al cálculo).
  // Si el armado falla (base lenta, una tarjeta de la copa que no se leyó), el visor sin sesión no ve una pantalla
  // de error: su navegador arma la vista desde la respuesta cacheada de `/live` y reintenta solo. Con sesión,
  // error.tsx (Reintentar): su vista puede ser la privada (`/neto`) y no se le muestra la pública en su lugar.
  let data: Awaited<ReturnType<typeof armarTorneoEnVivo>>
  try {
    data = await armarTorneoEnVivo(supabase, row, { visorConSesion: !!user, leerIndices: indicesDePerfil, leerNombres: nombresDePerfil })
  } catch (err) {
    if (user) throw err
    void captureError(err, { context: 'torneo.en-vivo.render-anonimo', meta: { slug } })
    return <EnVivoDesdeLive slug={slug} matchAbierto={matchAbierto} tarjetaDelMatch={tarjetaDelMatch} />
  }
  return (
    <LiveView
      tournament={data.tournament}
      players={data.players}
      teams={data.teams}
      copa={data.copa}
      categories={data.categories}
      groups={data.groups}
      audiencia={esOrganizador ? 'organizer' : 'player'}
      conSesion={!!user}
      fuera={data.fuera}
      matchAbierto={matchAbierto}
      tarjetaDelMatch={tarjetaDelMatch}
      evento={evento}
      siguientePaso={siguientePaso}
      tarjetaRegistrada={!!user && vieneDeFinalizar}
    />
  )
}

/**
 * La siguiente tarjeta del anotador en el evento (`siguientePasoDelAnotador`). Nunca rompe el en vivo: si sus tarjetas
 * no se pueden leer, se reporta y, si viene de finalizar, igual se le ofrece volver al evento.
 */
async function siguientePasoEnElEvento(
  supabase: Awaited<ReturnType<typeof createClient>>, userId: string, evento: EventoDelEnVivoConTorneos, torneoQueMira: string, vieneDeFinalizar: boolean,
): Promise<SiguientePasoDelAnotador | null> {
  let tarjetas: Awaited<ReturnType<typeof fetchPantallasQueAnotaEnElEvento>> = []
  try {
    tarjetas = await fetchPantallasQueAnotaEnElEvento(supabase as unknown as SupabaseClient, userId, evento.torneos)
  } catch (err) {
    void captureError(err, { context: 'torneo.en-vivo.siguiente-tarjeta', level: 'warning', userId })
  }
  return siguientePasoDelAnotador({ tarjetas, torneos: evento.torneos, eventoSlug: evento.slug, torneoQueMira, vieneDeFinalizar })
}
