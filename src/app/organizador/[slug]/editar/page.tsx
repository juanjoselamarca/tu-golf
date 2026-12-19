import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { redirect } from 'next/navigation'
import EditTorneoForm from './EditTorneoForm'
import { loginUrl } from '@/lib/auth/login-url'
import { leerTorneoParaEditar } from '@/lib/data/tournaments/editar-torneo'
import { fetchCanchasDelTorneo } from '@/lib/data/nuevo-torneo'
import { getViewerTournamentAccess } from '@/lib/data/tournaments/viewer-access'

export default async function EditarTorneoPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl(`/organizador/${params.slug}/editar`))

  const tournament = await leerTorneoParaEditar(supabase, params.slug)
  if (!tournament) redirect('/dashboard')
  const access = await getViewerTournamentAccess(tournament, user.id)
  if (!access.can('tournament.edit')) redirect('/dashboard')

  // El mismo catálogo que el paso «Cancha» de crear: recorridos del club, escudo y avisos de aptitud.
  const courses = await fetchCanchasDelTorneo(supabase)

  return <EditTorneoForm tournament={tournament} courses={courses} />
}
