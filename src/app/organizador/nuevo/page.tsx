// src/app/organizador/nuevo/page.tsx
//
// Server component. Carga los datos del editor (`@/lib/data/nuevo-torneo`) y, en un «Evento de dos formatos», el
// paso del evento según la URL; los pasa al editor cliente.

import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { redirect } from 'next/navigation'
import { fetchDatosDelNuevoTorneo, fetchPrimerTorneoDelEvento } from '@/lib/data/nuevo-torneo'
import TournamentDraftEditor from './TournamentDraftEditor'
import { loginUrl } from '@/lib/auth/login-url'
import { nombreDelEventoDeLaUrl, type EventoNuevo } from './evento-nuevo'

export const dynamic = 'force-dynamic'

interface NuevoTorneoPageProps {
  searchParams: Promise<{ draft?: string; evento?: string; eventoCon?: string }>
}

export default async function NuevoTorneoPage(props: NuevoTorneoPageProps) {
  const searchParams = await props.searchParams
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl('/organizador/nuevo'))

  // «Evento de dos formatos»: el nombre viaja en la URL; en el segundo torneo, también el primero (que tiene que ser
  // de este organizador). Un primero que no se encuentra deja el editor como un torneo suelto, sin vincular nada.
  const nombreDelEvento = nombreDelEventoDeLaUrl(searchParams.evento)
  const slugDelPrimero = nombreDelEvento ? searchParams.eventoCon : undefined
  const [{ courses, drafts, tournaments }, primero] = await Promise.all([
    fetchDatosDelNuevoTorneo(supabase, user.id),
    slugDelPrimero ? fetchPrimerTorneoDelEvento(supabase, user.id, slugDelPrimero) : Promise.resolve(null),
  ])
  let evento: EventoNuevo | null = null
  if (nombreDelEvento) {
    if (!slugDelPrimero) evento = { paso: 'primero', nombre: nombreDelEvento }
    else if (primero) evento = { paso: 'segundo', nombre: nombreDelEvento, primero }
  }

  return (
    <TournamentDraftEditor
      // Pasar de un torneo del evento al siguiente (o entrar y salir del evento) es la misma ruta: el editor se monta
      // de nuevo para arrancar limpio, con su pantalla de inicio, en vez de seguir sobre el borrador ya convertido.
      key={evento ? `${evento.paso}:${evento.nombre}` : 'suelto'}
      userId={user.id}
      courses={courses}
      existingDrafts={drafts}
      recentTournaments={tournaments}
      initialDraftId={searchParams.draft}
      evento={evento}
    />
  )
}
