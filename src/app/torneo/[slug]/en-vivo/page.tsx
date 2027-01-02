// src/app/torneo/[slug]/en-vivo/page.tsx
// Server component: render inicial. Ruta PÚBLICA de solo lectura (LB-14: el espectador del
// LB Open entra por link o QR, sin cuenta). Todo visor ve lo mismo, neto incluido (decisión de
// Juanjo 28-dic): el polling va a la ruta cacheable `/live` (CDN), no pesa sobre Supabase. No es
// PRO (decisión 24-nov-2026).
// Los datos salen de la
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
import { crucesDeLaLlaveDelTorneo } from '@/lib/data/tournaments/cruces-de-la-llave-servidor'
import { fetchEventoDelEnVivo, type EventoDelEnVivoConTorneos } from '@/lib/data/torneos-dos-formatos'
import { fetchPantallasQueAnotaEnElEvento } from '@/lib/data/tournaments/pantallas-del-anotador'
import { fetchAnotaLaTarjetaDelTorneo } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { siguientePasoDelAnotador, type SiguientePasoDelAnotador } from '@/lib/torneo/siguiente-del-anotador'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PARAM_MATCH_DE_LA_COPA, PARAM_TARJETA_DEL_MATCH, tarjetaPedidaDelMatch } from '@/lib/torneo/match-en-la-copa'
import InvitacionACrear from '@/components/ronda/InvitacionACrear'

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
  // En un evento, quien anota ve su siguiente tarjeta como acción principal (la vuelta al evento es la de la cabecera).
  const tarjetaFinalizada = tarjetaPedidaDelMatch(params?.[PARAM_TARJETA_DEL_MATCH])
  const vieneDeFinalizar = tarjetaFinalizada != null
  const [esOrganizador, siguientePaso] = await Promise.all([
    viewerCanOrFalse(row, user?.id, 'tournament.view', 'torneo.en-vivo.acceso'),
    user && evento ? siguientePasoEnElEvento(supabase, user.id, evento, { slug, id: row.id }, tarjetaFinalizada) : null,
  ])

  // Índices: lectura canónica de #509 (servicio; solo entra al cálculo).
  // Si el armado falla (base lenta, una tarjeta de la copa que no se leyó), el visor sin sesión no ve una pantalla
  // de error: su navegador arma la vista desde la respuesta cacheada de `/live` y reintenta solo. Con sesión,
  // error.tsx (Reintentar): su vista lleva lo propio del anotador (siguiente paso, tarjeta registrada), que `/live` no trae.
  let data: Awaited<ReturnType<typeof armarTorneoEnVivo>>
  try {
    data = await armarTorneoEnVivo(supabase, row, { leerIndices: indicesDePerfil, leerNombres: nombresDePerfil, leerCruces: crucesDeLaLlaveDelTorneo })
  } catch (err) {
    if (user) throw err
    void captureError(err, { context: 'torneo.en-vivo.render-anonimo', meta: { slug } })
    return <EnVivoDesdeLive slug={slug} matchAbierto={matchAbierto} tarjetaDelMatch={tarjetaDelMatch} />
  }
  return (
    <>
    <LiveView
      tournament={data.tournament}
      players={data.players}
      teams={data.teams}
      copa={data.copa}
      llave={data.llave}
      hoyosDeLasTarjetas={data.hoyosDeLasTarjetas}
      categories={data.categories}
      groups={data.groups}
      audiencia={esOrganizador ? 'organizer' : 'player'}
      fuera={data.fuera}
      matchAbierto={matchAbierto}
      tarjetaDelMatch={tarjetaDelMatch}
      evento={evento}
      siguientePaso={siguientePaso}
      tarjetaRegistrada={!!user && vieneDeFinalizar}
    />
    <InvitacionACrear />
    </>
  )
}

/**
 * La tarjeta del anotador en este torneo (`siguientePasoDelAnotador`): solo si anota acá, o si recién finalizó una
 * tarjeta de este torneo (`tarjetaFinalizada`, verificada en la base). Nunca rompe el en vivo: si sus tarjetas no se
 * pueden leer, se reporta y no se ofrece nada (la cabecera igual vuelve al evento).
 */
async function siguientePasoEnElEvento(
  supabase: Awaited<ReturnType<typeof createClient>>, userId: string, evento: EventoDelEnVivoConTorneos,
  torneoQueMira: { slug: string; id: string }, tarjetaFinalizada: string | null,
): Promise<SiguientePasoDelAnotador | null> {
  const lector = supabase as unknown as SupabaseClient
  let tarjetas: Awaited<ReturnType<typeof fetchPantallasQueAnotaEnElEvento>> = []
  let acabaDeFinalizarAqui = false
  try {
    ;[tarjetas, acabaDeFinalizarAqui] = await Promise.all([
      fetchPantallasQueAnotaEnElEvento(lector, userId, evento.torneos),
      // Si solo falla esta verificación, se pierde el paso al otro torneo, nunca el «Anotar» de sus tarjetas de acá.
      tarjetaFinalizada
        ? fetchAnotaLaTarjetaDelTorneo(lector, userId, tarjetaFinalizada, torneoQueMira.id).catch((err: unknown) => {
          void captureError(err, { context: 'torneo.en-vivo.acaba-de-finalizar', level: 'warning', userId })
          return false
        })
        : false,
    ])
  } catch (err) {
    void captureError(err, { context: 'torneo.en-vivo.siguiente-tarjeta', level: 'warning', userId })
    return null
  }
  return siguientePasoDelAnotador({ tarjetas, torneos: evento.torneos, torneoQueMira: torneoQueMira.slug, acabaDeFinalizarAqui })
}
