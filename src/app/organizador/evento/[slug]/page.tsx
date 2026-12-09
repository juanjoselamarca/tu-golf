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
import { fetchEventoSinPanel, fetchPanelDelEvento } from '@/lib/data/panel-del-evento'
import { getViewerTournamentAccess } from '@/lib/data/tournaments/viewer-access'
import { rutaDelEvento, rutaPanelDelEvento } from '@/golf/torneo/entrada-del-evento'
import { PanelDelEvento } from './components/PanelDelEvento'
import { PanelDelEventoNoDisponible } from './components/PanelDelEventoNoDisponible'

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
  // Sin panel completo no se devuelve mudo a Mis torneos: su tarjeta del evento traería de vuelta acá (un bucle). Se
  // ofrece entrar a cada torneo que sí se lee; el panel de cada uno vuelve a validar el acceso.
  if (!evento) {
    const conocido = await fetchEventoSinPanel(supabase, slug)
    // Mismo predicado que el panel: solo se ofrecen los torneos que esta cuenta organiza. Si no organiza ninguno (o el
    // evento no se lee), va a la portada pública, como cualquier espectador.
    const accesosConocidos = await Promise.all(conocido.torneos.map((t) => getViewerTournamentAccess(t, user.id)))
    const propios = conocido.torneos.filter((_, i) => accesosConocidos[i].can('tournament.view'))
    if (conocido.nombre != null && propios.length === 0) redirect(rutaDelEvento(slug))
    return <PanelDelEventoNoDisponible nombre={conocido.nombre} torneos={propios} motivo="incompleto" />
  }

  // Solo quien organiza los dos torneos (dueño o admin, lo mismo que pide el panel de cada torneo) ve el panel. Quien
  // organiza solo uno entra a ese desde acá; cualquier otro ve la portada pública, que es lo que comparte el comité.
  const accesos = await Promise.all(evento.torneos.map((t) => getViewerTournamentAccess(t, user.id)))
  if (!accesos.every((a) => a.can('tournament.view'))) {
    const suyos = evento.torneos.filter((_, i) => accesos[i].can('tournament.view'))
    if (suyos.length === 0) redirect(rutaDelEvento(slug))
    return <PanelDelEventoNoDisponible nombre={evento.nombre} torneos={suyos} motivo="organizas_uno" />
  }

  return <PanelDelEvento evento={evento} />
}
