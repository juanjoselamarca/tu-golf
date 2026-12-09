// src/app/organizador/evento/[slug]/page.tsx
//
// Panel del evento de dos formatos para el organizador (Juanjo 9-dic, LB Open): los dos torneos juntos, cada uno con su
// estado, lo armado y sus acciones. Server component con auth obligatorio; la vista vive en ./components.

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { loginUrl } from '@/lib/auth/login-url'
import { captureError } from '@/lib/error-tracking'
import { fetchPanelDelEvento } from '@/lib/data/panel-del-evento'
import { getViewerTournamentAccess } from '@/lib/data/tournaments/viewer-access'
import { rutaDelEvento, rutaPanelDelEvento } from '@/golf/torneo/entrada-del-evento'
import { PanelDelEvento } from './components/PanelDelEvento'

export const metadata: Metadata = { title: 'Panel del evento — Golfers+' }

export const dynamic = 'force-dynamic'

export default async function PanelDelEventoPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl(rutaPanelDelEvento(slug)))

  // Un error de la base lanza a error.tsx (Reintentar): nunca se trata como «no existe».
  const evento = await fetchPanelDelEvento(supabase, slug, (error, torneoId) => {
    void captureError(error, { context: 'organizador.evento.preparacion', level: 'warning', meta: { slug, torneoId } })
  })
  if (!evento) redirect('/organizador')

  // Solo quien organiza los dos torneos (dueño o admin, lo mismo que pide el panel de cada torneo). Cualquier otro ve la
  // portada pública, que es lo que comparte el comité.
  const accesos = await Promise.all(evento.torneos.map((t) => getViewerTournamentAccess(t, user.id)))
  if (!accesos.every((a) => a.can('tournament.view'))) redirect(rutaDelEvento(slug))

  return <PanelDelEvento evento={evento} />
}
