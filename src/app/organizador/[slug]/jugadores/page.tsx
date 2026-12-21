import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { redirect } from 'next/navigation'
import JugadoresPanel from './JugadoresPanel'
import { ProveedorDelPanel } from './hooks/contextoDelPanel'
import type { Category, Player, Tournament } from './types'
import { loginUrl } from '@/lib/auth/login-url'
import { fetchInscritosYCategorias, fetchTorneoDelPanel } from '@/lib/data/tournaments/panel-jugadores'
import { getViewerTournamentAccess } from '@/lib/data/tournaments/viewer-access'
import { fetchSlugDelEventoDelTorneo } from '@/lib/data/torneos-dos-formatos'
import { fetchTorneosParaTraer } from '@/lib/data/tournaments/traer-inscritos'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { captureError } from '@/lib/error-tracking'

export default async function JugadoresPage(
  props: {
    params: Promise<{ slug: string }>
    searchParams: Promise<{ repite?: string }>
  }
) {
  const [params, { repite }] = await Promise.all([props.params, props.searchParams])
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl(`/organizador/${params.slug}/jugadores`))

  const tournament = await fetchTorneoDelPanel<Tournament & { organizer_id: string; codigo?: string | null }>(
    supabase,
    params.slug,
  )
  if (!tournament) redirect('/dashboard')
  // A failed read throws to error.tsx (Reintentar), never redirects as if the user had no access.
  const access = await getViewerTournamentAccess(tournament, user.id)
  if (!access.can('tournament.view')) redirect('/dashboard')

  // El evento en que está (si está en uno) se lee acá: el «volver» nace apuntando a su panel, sin esperar al cliente.
  // Si la lectura falla, el panel se abre igual y el cliente lo resuelve al cargar el evento (`useTorneoDosFormatos`).
  const [{ players, categories }, slugDelEvento, torneosParaTraer] = await Promise.all([
    fetchInscritosYCategorias<Player, Category>(supabase, tournament.id),
    fetchSlugDelEventoDelTorneo(supabase, tournament.id).catch((error: unknown) => {
      void captureError(error, { context: 'organizador.panel.slug_del_evento', level: 'warning', meta: { torneoId: tournament.id } })
      return null
    }),
    // Comodidad, no requisito: si no se pueden leer, el panel se abre igual y la lista se pega.
    torneoSinEmpezar(tournament.status)
      ? fetchTorneosParaTraer(supabase, tournament, user.id, repite).catch((error: unknown) => {
        void captureError(error, { context: 'organizador.panel.torneos_para_traer', level: 'warning', meta: { torneoId: tournament.id } })
        return []
      })
      : [],
  ])

  return (
    <ProveedorDelPanel tournament={tournament} categorias={categories} torneosParaTraer={torneosParaTraer}>
      <JugadoresPanel
        tournament={tournament}
        initialPlayers={players}
        categories={categories}
        slugDelEventoInicial={slugDelEvento}
      />
    </ProveedorDelPanel>
  )
}
