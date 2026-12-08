import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { checkFeatureAccess, rechazoDeFeature } from '@/golf/billing/require-feature'
import { isUuid } from '@/lib/uuid'
import { MAX_TOURNAMENT_ADMINS } from '@/golf/torneo/permissions'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  const rl = checkRateLimit(`draft-collab:${user.id}`, 20, 60 * 60 * 1000)
  if (!rl.allowed) return NextResponse.json({ error: 'Demasiados intentos. Intenta más tarde.' }, { status: 429, headers: rateLimitHeaders(rl) })

  // Gate Pro: colaboradores requiere plan Pro
  const access = await checkFeatureAccess(supabase, user.id, 'tournament-collab')
  const rechazo = rechazoDeFeature(access, 'tournament-collab')
  if (rechazo) return NextResponse.json(rechazo.body, { status: rechazo.status })

  const body = (await req.json().catch(() => null)) as { user_id_to_add?: unknown } | null
  const user_id_to_add = body?.user_id_to_add
  if (!isUuid(user_id_to_add)) {
    return NextResponse.json({ error: 'user_id_to_add inválido' }, { status: 400 })
  }

  const { data: d, error: dErr } = await supabase
    .from('tournament_drafts')
    .select('owner_id')
    .eq('id', params.id)
    .single()
  if (dErr || !d) return NextResponse.json({ error: 'Draft no encontrado' }, { status: 404 })
  if (d.owner_id !== user.id) return NextResponse.json({ error: 'Solo owner puede invitar' }, { status: 403 })

  const { count } = await supabase
    .from('tournament_draft_collaborators')
    .select('user_id', { count: 'exact', head: true })
    .eq('draft_id', params.id)
  if ((count || 0) >= MAX_TOURNAMENT_ADMINS) return NextResponse.json({ error: `Máximo ${MAX_TOURNAMENT_ADMINS} admins por draft` }, { status: 409 })

  const { error: insErr } = await supabase
    .from('tournament_draft_collaborators')
    .insert({ draft_id: params.id, user_id: user_id_to_add, role: 'collaborator', added_by: user.id })

  if (insErr) {
    if (insErr.code === '23505') return NextResponse.json({ error: 'Ya es colaborador' }, { status: 409 })
    return NextResponse.json({ error: 'Error al agregar colaborador.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
