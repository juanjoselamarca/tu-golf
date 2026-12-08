// src/app/evento/[slug]/page.tsx
//
// Portada pública del «Torneo dos formatos»: el link que el organizador manda por WhatsApp. La RLS decide qué ve
// cada uno: un anónimo solo la recibe con los dos torneos públicos (si no, 404 como la ficha en borrador); el
// organizador la ve siempre, con el botón del borrador deshabilitado.
// Entrada única por link (LB Open 10-dic): con sesión se busca si quien la abre anota una tarjeta de alguno de los dos
// torneos (`fetchTarjetasQueAnoto`: la regla `anotaLaRonda`, solo sus propias tarjetas), un botón por pantalla del
// scorer (`pantallasDeLasTarjetas`). Un anónimo no consulta nada
// de quién anota.

import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { fetchPortadaPorSlug, fetchPrimerasSalidas } from '@/lib/data/torneos-dos-formatos'
import { fetchTarjetasQueAnoto, rutaDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { captureError } from '@/lib/error-tracking'
import { viewerCanOrFalse } from '@/lib/data/tournaments/viewer-access'
import { pantallasDeLasTarjetas } from '@/lib/torneo/pantalla-de-la-salida'
import { esFalloTransitorioDeAuth } from '@/lib/auth/fallo-transitorio-auth'
import {
  destinoDirectoDelAnotador, PARAMETRO_VER_PORTADA, PARAMETRO_VINO_A_ANOTAR, type TarjetaQueAnotaEnElEvento,
} from '@/golf/torneo/entrada-del-evento'
import { PortadaDosFormatos, type QuienMira } from '@/components/torneo/PortadaDosFormatos'
import { nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import { SITE_URL } from '@/lib/site-url'

export const dynamic = 'force-dynamic'

const portadaDe = cache(async (slug: string) => {
  const supabase = await createClient()
  return fetchPortadaPorSlug(supabase, slug)
})

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await props.params
  const evento = await portadaDe(slug).catch(() => null)
  if (!evento) return { title: 'Golfers+' }
  // Lo lee quien recibe el link por WhatsApp (familia, amigos): a qué entra, no «inscríbete» (inscribe el comité).
  // Los nombres cortos de la portada («Ryder y Padre-Hijo»), no los largos con el nombre del evento repetido.
  const corto = (t: typeof evento.primero) => nombreEnElEvento(t.name, evento.nombre, t.lados)
  const descripcion = `${corto(evento.primero)} y ${corto(evento.segundo)}. Sigue el marcador en vivo.`
  const title = `${evento.nombre} — Golfers+`
  return {
    // URL absoluta de la imagen (opengraph-image) en la vista previa de WhatsApp, también fuera de Vercel.
    metadataBase: new URL(SITE_URL),
    title,
    description: descripcion,
    openGraph: { title, description: descripcion, siteName: 'Golfers+', locale: 'es_CL', type: 'website' },
    // La imagen la ponen opengraph-image / twitter-image (1200×630): tarjeta grande en WhatsApp y redes.
    twitter: { card: 'summary_large_image', title, description: descripcion },
  }
}

export default async function EventoPage(props: {
  params: Promise<{ slug: string }>
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await props.params
  const evento = await portadaDe(slug)
  if (!evento) notFound()
  const [quien, salidas] = await Promise.all([
    quienMira(evento.primero, evento.segundo),
    createClient().then(supabase => fetchPrimerasSalidas(supabase, [evento.primero.id, evento.segundo.id])),
  ])
  // El anotador cae directo en su tarjeta: el mismo link para todos, cero toques para quien anota.
  const parametros = await props.searchParams
  const pideLaPortada = parametros?.[PARAMETRO_VER_PORTADA] != null
  const destino = destinoDirectoDelAnotador(quien.tarjetas, pideLaPortada, [evento.primero, evento.segundo])
  if (destino) redirect(destino)
  // Viene de «Soy anotador» y su cuenta no anota nada: la portada se lo dice (si no, vuelve igual que antes de entrar).
  const vinoAAnotar = parametros?.[PARAMETRO_VINO_A_ANOTAR] != null
  return <PortadaDosFormatos evento={evento} ahora={new Date()} quien={{ ...quien, vinoAAnotar }} salidas={Object.fromEntries(salidas)} />
}

/**
 * Quién abre la portada y qué tarjetas del evento anota. Si no se puede saber (Auth caído o lento, o falla la lectura
 * de sus tarjetas), la portada igual se muestra como espectador y avisa que no pudo ver si anota; nunca 500 por esto.
 * Sin sesión (o con una vencida: `esFalloTransitorioDeAuth` false) es un anónimo normal.
 */
async function quienMira(...torneos: Array<{ id: string; slug: string }>): Promise<QuienMira> {
  const supabase = await createClient()
  let user: { id: string; email?: string | null } | null = null
  try {
    const { data, error } = await supabase.auth.getUser()
    if (error && esFalloTransitorioDeAuth(error)) {
      void captureError(error, { context: 'evento.portada.get_user', level: 'warning' })
      return { userId: null, tarjetas: [], sinLecturaDeTarjetas: true }
    }
    user = data.user
  } catch (error) {
    void captureError(error, { context: 'evento.portada.get_user', level: 'warning' })
    return { userId: null, tarjetas: [], sinLecturaDeTarjetas: true }
  }
  if (!user) return { userId: null, tarjetas: [], sinLecturaDeTarjetas: false }
  const slugs = torneos.map(t => t.slug)
  // Never rejects: a failed access read hides the panel button and is reported.
  const paneles = Promise.all(torneos.map(t => viewerCanOrFalse(t, user.id, 'tournament.view', 'evento.portada.acceso')))
    .then(abre => torneos.filter((_, i) => abre[i]).map(t => t.id))
  try {
    const leidas = await fetchTarjetasQueAnoto(supabase, user.id, { torneoIds: torneos.map(t => t.id) })
    // Un botón por pantalla del scorer: las tarjetas de una salida que se anotan juntas van en uno («Anotar Match 3 y 4»).
    const tarjetas: TarjetaQueAnotaEnElEvento[] = pantallasDeLasTarjetas(leidas.filter(t => t.torneo && slugs.includes(t.torneo.slug)))
      .map(pantalla => ({
        torneoSlug: pantalla[0].torneo!.slug,
        grupos: pantalla.map(t => t.torneo!.grupo),
        href: rutaDeLaTarjeta(pantalla[0].codigo),
      }))
    return { userId: user.id, tarjetas, sinLecturaDeTarjetas: false, email: user.email ?? null, paneles: await paneles }
  } catch (error) {
    void captureError(error, { context: 'evento.portada.tarjetas_que_anoto', userId: user.id })
    return { userId: user.id, tarjetas: [], sinLecturaDeTarjetas: true, paneles: await paneles }
  }
}
