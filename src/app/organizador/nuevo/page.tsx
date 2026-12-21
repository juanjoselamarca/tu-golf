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
import { nombreDelEvento as leerNombreDelEvento, rutaDelSegundoTorneo, type EventoNuevo, type ProblemaDelEvento } from './evento-nuevo'
import { arranqueDeLaPagina } from './arranque'
import { PantallaDelProblema } from './components/EventoNuevo'

export const dynamic = 'force-dynamic'

interface NuevoTorneoPageProps {
  searchParams: Promise<{ draft?: string; evento?: string; eventoCon?: string; repetir?: string }>
}

export default async function NuevoTorneoPage(props: NuevoTorneoPageProps) {
  const searchParams = await props.searchParams
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl('/organizador/nuevo'))

  // «Evento de dos formatos»: el nombre viaja en la URL; en el segundo torneo, también el primero (que tiene que ser
  // de este organizador y estar libre). Si no se puede seguir unido a él, se dice en vez de abrir un torneo suelto.
  const nombreDelEvento = leerNombreDelEvento(searchParams.evento)
  const slugDelPrimero = nombreDelEvento ? searchParams.eventoCon : undefined
  const [{ courses, drafts, borradorEnBlancoId, tournaments, libresParaEvento, canchaHabitualId }, primero] = await Promise.all([
    fetchDatosDelNuevoTorneo(supabase, user.id),
    slugDelPrimero && nombreDelEvento ? fetchPrimerTorneoDelEvento(supabase, user.id, slugDelPrimero, nombreDelEvento) : Promise.resolve(null),
  ])
  let evento: EventoNuevo | null = null
  let problema: ProblemaDelEvento | null = null
  if (nombreDelEvento) {
    if (!primero) evento = { paso: 'primero', nombre: nombreDelEvento }
    else if (primero.estado === 'ok') evento = { paso: 'segundo', nombre: nombreDelEvento, primero: primero.primero }
    else if (primero.estado === 'ya_en_otro_evento') problema = { tipo: 'ya_en_otro_evento', nombre: nombreDelEvento, primero: primero.primero, otroEvento: primero.evento }
    else if (primero.estado === 'ya_empezo') problema = { tipo: 'ya_empezo', nombre: nombreDelEvento, primero: primero.primero }
    else if (primero.estado === 'ya_armado') problema = { tipo: 'ya_armado', nombre: nombreDelEvento, portadaSlug: primero.evento.slug, segundoSlug: primero.evento.segundoSlug }
    else problema = { tipo: primero.estado === 'error' ? 'no_se_pudo_leer' : 'no_encontrado', nombre: nombreDelEvento }
  }
  if (problema && slugDelPrimero && nombreDelEvento) {
    // Reintentar vuelve a la misma URL, con el borrador si ya había uno abierto.
    const reintentar = `${rutaDelSegundoTorneo(nombreDelEvento, slugDelPrimero)}${searchParams.draft ? `&draft=${encodeURIComponent(searchParams.draft)}` : ''}`
    return <PantallaDelProblema problema={problema} reintentar={reintentar} draftId={searchParams.draft} />
  }

  return (
    <TournamentDraftEditor
      // Pasar de un torneo del evento al siguiente (o entrar y salir del evento) es la misma ruta: el editor se monta
      // de nuevo para arrancar limpio en vez de seguir sobre el borrador ya convertido.
      key={evento ? `${evento.paso}:${evento.nombre}` : 'suelto'}
      userId={user.id}
      courses={courses}
      existingDrafts={drafts}
      recentTournaments={tournaments}
      libresParaEvento={libresParaEvento}
      canchaHabitualId={canchaHabitualId}
      initialDraftId={searchParams.draft}
      arranque={arranqueDeLaPagina({ draft: searchParams.draft, repetir: searchParams.repetir, evento, borradorEnBlancoId })}
      evento={evento}
    />
  )
}
