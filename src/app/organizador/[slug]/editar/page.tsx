import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { redirect } from 'next/navigation'
import EditTorneoForm from './EditTorneoForm'
import { loginUrl } from '@/lib/auth/login-url'

export interface CourseOption { id: string; nombre: string; ciudad: string | null }

interface TournamentData {
  id: string; name: string; slug: string; format: string; hole_count: number
  tees: string; use_handicap: boolean; date_start: string | null
  cover_image_url: string | null; courses: { id: string; nombre: string } | null
  has_scores?: boolean; status?: string
}

export default async function EditarTorneoPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl(`/organizador/${params.slug}/editar`))

  const { data: tournament } = await supabase
    .from('tournaments')
    .select('id, name, slug, format, hole_count, tees, use_handicap, date_start, cover_image_url, organizer_id, status, courses(id, nombre)')
    .eq('slug', params.slug)
    .single()

  if (!tournament || tournament.organizer_id !== user.id) redirect('/dashboard')

  // Check if any scores exist (hole_scores from any round in this tournament)
  // hole_scores no tiene tournament_id: se cuenta por la tarjeta (rounds.tournament_id). Con head: true, data viene
  // siempre null; lo que vale es count.
  const { count: scoresCount } = await supabase
    .from('hole_scores')
    .select('id, rounds!inner(tournament_id)', { count: 'exact', head: true })
    .eq('rounds.tournament_id', tournament.id)

  const has_scores = (scoresCount ?? 0) > 0

  const { data: coursesRaw } = await supabase
    .from('courses')
    .select('id, nombre, ciudad')
    // Solo fichas vigentes: la manual archivada por «FedeGolf manda» no se ofrece (LB-21).
    .eq('activa', true)
    .is('canonical_course_id', null)
    .order('nombre')

  const courses = (coursesRaw as CourseOption[]) || []

  return <EditTorneoForm tournament={{ ...tournament, has_scores } as unknown as TournamentData} courses={courses} />
}
