// Acceso al scoring del organizador: solo quien tiene tournament.view (dueño o admin), igual que el panel de jugadores.
// La página es cliente y no se controlaba: cualquiera con sesión y el link veía las tarjetas con «Reabrir» y, en un
// torneo sin grupos, la grilla para anotar, y el servidor le rechazaba cada toque.

import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { loginUrl } from '@/lib/auth/login-url'
import { fetchTorneoDelPanel } from '@/lib/data/tournaments/panel-jugadores'
import { getViewerTournamentAccess } from '@/lib/data/tournaments/viewer-access'

export default async function ScoringLayout(props: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl(`/organizador/${slug}/scoring`))

  const tournament = await fetchTorneoDelPanel<{ id: string }>(supabase, slug)
  if (!tournament) redirect('/dashboard')
  // Una lectura fallida sube al error.tsx de la app (Reintentar), nunca redirige como si no tuviera acceso.
  const access = await getViewerTournamentAccess(tournament, user.id)
  if (!access.can('tournament.view')) redirect('/dashboard')

  return <>{props.children}</>
}
