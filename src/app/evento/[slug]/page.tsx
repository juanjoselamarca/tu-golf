// src/app/evento/[slug]/page.tsx
//
// Portada pública del «Torneo dos formatos»: el link que el organizador manda por WhatsApp. La RLS decide qué ve
// cada uno: un anónimo solo la recibe con los dos torneos públicos (si no, 404 como la ficha en borrador); el
// organizador la ve siempre, con el botón del borrador deshabilitado.
// Entrada única por link (LB Open 10-dic): con sesión se busca si quien la abre anota una tarjeta de alguno de los dos
// torneos (`fetchTarjetasQueAnoto`: la regla `anotaLaRonda`, solo sus propias tarjetas). Un anónimo no consulta nada
// de quién anota.

import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { fetchPortadaPorSlug, fetchPrimerasSalidas } from '@/lib/data/torneos-dos-formatos'
import { fetchTarjetasQueAnoto, rutaDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { captureError } from '@/lib/error-tracking'
import { esFalloTransitorioDeAuth } from '@/lib/auth/fallo-transitorio-auth'
import type { TarjetaQueAnotaEnElEvento } from '@/golf/torneo/entrada-del-evento'
import { PortadaDosFormatos, type QuienMira } from '@/components/torneo/PortadaDosFormatos'

export const dynamic = 'force-dynamic'

const portadaDe = cache(async (slug: string) => {
  const supabase = await createClient()
  return fetchPortadaPorSlug(supabase, slug)
})

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await props.params
  const evento = await portadaDe(slug).catch(() => null)
  if (!evento) return { title: 'Golfers+' }
  // «en cada torneo que juegues»: los mismos jugadores suelen jugar los dos (LB Open: Ryder 1-9 y Padre-Hijo 10-18).
  const descripcion = `${evento.primero.name} y ${evento.segundo.name}. Inscríbete en cada torneo que juegues.`
  const title = `${evento.nombre} — Golfers+`
  return {
    title,
    description: descripcion,
    openGraph: { title, description: descripcion, siteName: 'Golfers+', locale: 'es_CL', type: 'website' },
    twitter: { card: 'summary', title, description: descripcion },
  }
}

export default async function EventoPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const evento = await portadaDe(slug)
  if (!evento) notFound()
  const [quien, salidas] = await Promise.all([
    quienMira(evento.primero, evento.segundo),
    createClient().then(supabase => fetchPrimerasSalidas(supabase, [evento.primero.id, evento.segundo.id])),
  ])
  return <PortadaDosFormatos evento={evento} ahora={new Date()} quien={quien} salidas={Object.fromEntries(salidas)} />
}

/**
 * Quién abre la portada y qué tarjetas del evento anota. Si no se puede saber (Auth caído o lento, o falla la lectura
 * de sus tarjetas), la portada igual se muestra como espectador y avisa que no pudo ver si anota; nunca 500 por esto.
 * Sin sesión (o con una vencida: `esFalloTransitorioDeAuth` false) es un anónimo normal.
 */
async function quienMira(...torneos: Array<{ id: string; slug: string }>): Promise<QuienMira> {
  const supabase = await createClient()
  let user: { id: string } | null = null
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
  try {
    const leidas = await fetchTarjetasQueAnoto(supabase, user.id, { torneoIds: torneos.map(t => t.id) })
    const tarjetas: TarjetaQueAnotaEnElEvento[] = leidas.flatMap(t =>
      t.torneo && slugs.includes(t.torneo.slug)
        ? [{ torneoSlug: t.torneo.slug, grupo: t.torneo.grupo, href: rutaDeLaTarjeta(t.codigo) }]
        : [],
    )
    return { userId: user.id, tarjetas, sinLecturaDeTarjetas: false }
  } catch (error) {
    void captureError(error, { context: 'evento.portada.tarjetas_que_anoto', userId: user.id })
    return { userId: user.id, tarjetas: [], sinLecturaDeTarjetas: true }
  }
}
