import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { tournamentConfigPartialSchema, tournamentConfigSchema } from '@/lib/draft/schema'
import { deepMergeConfig } from '@/lib/draft/deep-merge-config'
import { upgradeConfig } from '@/lib/draft/upgrade-config'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { isUuid } from '@/lib/uuid'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const { data, error } = await supabase
    .from('tournament_drafts')
    .select('*, tournament_draft_collaborators(user_id, role)')
    .eq('id', params.id)
    .single()

  if (error || !data) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })

  // Enriquecer collaborators con full_name desde profiles. No hay FK directa
  // entre tournament_draft_collaborators.user_id y profiles.id (ambas FK a
  // auth.users), así que hacemos el join manual con una query separada.
  const collabs = (data.tournament_draft_collaborators as Array<{ user_id: string; role: string }> | null) ?? []
  const userIds = collabs.map((c) => c.user_id)
  if (userIds.length > 0) {
    // El email de colaboradores lo lee solo el service role (RLS column-level
    // bloquea email para el rol público). El acceso al draft ya se validó arriba.
    const { data: profiles } = await createAdminClient()
      .from('profiles')
      .select('id, name, email')
      .in('id', userIds)
    const byId = new Map((profiles ?? []).map((p) => [p.id as string, p as { id: string; name: string | null; email: string | null }]))
    const enriched = collabs.map((c) => ({
      user_id: c.user_id,
      role: c.role,
      name: byId.get(c.user_id)?.name ?? null,
      email: byId.get(c.user_id)?.email ?? null,
    }))
    return NextResponse.json({
      ok: true,
      draft: { ...data, tournament_draft_collaborators: enriched },
    })
  }

  return NextResponse.json({ ok: true, draft: data })
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  if (!isUuid(params.id)) {
    return NextResponse.json({ error: 'ID inválido' }, { status: 400 })
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  // Rate limit: 30 updates per minute per user (frequent autosave)
  const rl = checkRateLimit(`draft-patch:${user.id}`, 30, 60_000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Demasiados intentos. Espera un momento.' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  // JSON inválido o que no es un objeto → 400 (antes, 500 al leer body.config_partial).
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 })
  }
  const partialResult = tournamentConfigPartialSchema.safeParse(body.config_partial)
  if (!partialResult.success) {
    return NextResponse.json({ error: 'config_partial inválido', details: partialResult.error.issues }, { status: 400 })
  }
  const expectedVersion = body.version
  if (typeof expectedVersion !== 'number') {
    return NextResponse.json({ error: 'version requerido' }, { status: 400 })
  }

  // Lock del draft para evitar race
  const { data: current, error: cErr } = await supabase
    .from('tournament_drafts')
    .select('config, version, status')
    .eq('id', params.id)
    .single()

  if (cErr || !current) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
  if (current.status !== 'draft') return NextResponse.json({ error: 'Draft no editable' }, { status: 409 })
  if (current.version !== expectedVersion) {
    return NextResponse.json({ error: 'conflict', current_version: current.version, current_config: current.config }, { status: 409 })
  }

  const upgraded = upgradeConfig(current.config)
  const nextConfig = deepMergeConfig(
    upgraded,
    partialResult.data as import('@/lib/draft/types').TournamentConfigPartial,
  )

  const fullResult = tournamentConfigSchema.safeParse(nextConfig)
  if (!fullResult.success) {
    return NextResponse.json({ error: 'config resultante inválido', details: fullResult.error.issues }, { status: 400 })
  }

  const { data: updated, error: uErr } = await supabase
    .from('tournament_drafts')
    .update({ config: nextConfig, version: current.version + 1 })
    .eq('id', params.id)
    .eq('version', current.version)
    // La publicación no cambia `version`: sin esto, una edición en vuelo pisaba un borrador que ya se está publicando.
    .eq('status', 'draft')
    .select('id, version, config')
    .single()

  if (uErr || !updated) {
    return NextResponse.json({ error: 'conflict' }, { status: 409 })
  }

  await supabase.from('tournament_draft_events').insert({
    draft_id: params.id,
    actor_id: user.id,
    config_partial: partialResult.data,
    config_before: current.config,
    source: body.source === 'ai' ? 'ai' : 'manual',
  })

  return NextResponse.json({ ok: true, draft: updated })
}

export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  // Solo owner puede archivar
  const { data: d, error: dErr } = await supabase
    .from('tournament_drafts')
    .select('owner_id, status')
    .eq('id', params.id)
    .single()
  if (dErr || !d) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
  if (d.owner_id !== user.id) return NextResponse.json({ error: 'Solo el owner puede archivar' }, { status: 403 })

  await supabase
    .from('tournament_drafts')
    .update({ status: 'archived' })
    .eq('id', params.id)

  return NextResponse.json({ ok: true })
}
