// src/app/organizador/evento/[slug]/foto/page.tsx
//
// La foto del evento (variante B, Juanjo 10-dic): la cámara del panel trae acá. Solo quien edita los dos torneos;
// el resto vuelve al panel, que ya sabe qué ofrecerle.

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { loginUrl } from '@/lib/auth/login-url'
import { eventoQueEdita } from '@/lib/data/foto-del-evento'
import { esFotoDeLaGaleria } from '@/lib/eventos/galeria-de-portada'
import { rutaDeLaFotoDelEvento, rutaPanelDelEvento } from '@/golf/torneo/entrada-del-evento'
import { SelectorDeFoto } from '../components/SelectorDeFoto'

export const metadata: Metadata = { title: 'Foto del evento — Golfers+' }

export const dynamic = 'force-dynamic'

export default async function FotoDelEventoPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl(rutaDeLaFotoDelEvento(slug)))
  // Un error de la base lanza a error.tsx (Reintentar).
  const evento = await eventoQueEdita(supabase, slug, user.id)
  if (!evento) redirect(rutaPanelDelEvento(slug))
  const propia = evento.foto !== null && !esFotoDeLaGaleria(evento.foto)
  return <SelectorDeFoto slug={evento.slug} nombre={evento.nombre} guardada={evento.foto} propia={propia} />
}
