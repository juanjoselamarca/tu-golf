// src/app/evento/[slug]/page.tsx
//
// Portada pública del «Torneo dos formatos»: el link que el organizador manda por WhatsApp. La RLS decide qué ve
// cada uno: un anónimo solo la recibe con los dos torneos públicos (si no, 404 como la ficha en borrador); el
// organizador la ve siempre, con el botón del borrador deshabilitado.

import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { fetchPortadaPorSlug } from '@/lib/data/torneos-dos-formatos'
import { PortadaDosFormatos } from '@/components/torneo/PortadaDosFormatos'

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
  return <PortadaDosFormatos evento={evento} ahora={new Date()} />
}
