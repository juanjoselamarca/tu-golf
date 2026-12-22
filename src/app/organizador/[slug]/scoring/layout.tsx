// Acceso al scoring del organizador: solo quien tiene play.run, el permiso que exige cada acción de esta pantalla
// (/api/game, cerrar y reabrir tarjetas, cambiar anotador). Hoy lo tienen el dueño y los admins.
// La página es cliente y no se controlaba: cualquiera con sesión y el link veía las tarjetas con «Reabrir» y, en un
// torneo sin grupos, la grilla para anotar, y el servidor le rechazaba cada toque.

import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { loginUrl } from '@/lib/auth/login-url'
import { fetchIdDelTorneoDelPanel } from '@/lib/data/tournaments/panel-jugadores'
import { getViewerTournamentAccess } from '@/lib/data/tournaments/viewer-access'
import { createAdminClient } from '@/lib/supabaseAdmin'

export default async function ScoringLayout(props: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl(`/organizador/${slug}/scoring`))

  // Una lectura fallida (del torneo o del acceso) sube al error.tsx de la app (Reintentar), nunca redirige como si no
  // tuviera acceso: en plena ronda, con la base lenta, el organizador no puede terminar en /dashboard.
  // El id se lee con service role: la RLS de un borrador pide tournament.view, y la puerta es play.run (se resuelve
  // abajo). Con el cliente del usuario, quien tuviera play.run sin view caería a /dashboard antes del chequeo.
  const id = await fetchIdDelTorneoDelPanel(createAdminClient(), slug)
  if (!id) redirect('/dashboard')
  const access = await getViewerTournamentAccess({ id }, user.id)
  if (!access.can('play.run')) redirect('/dashboard')

  return <>{props.children}</>
}
