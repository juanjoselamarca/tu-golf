import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { isAdmin } from '@/lib/admin'
import { recomputeRoundsFromCatalog } from '@/lib/data/recompute-tee-rounds'
import { isUuid } from '@/lib/uuid'
import { captureError } from '@/lib/error-tracking'

export const dynamic = 'force-dynamic'

/**
 * Recompute on-demand de los diferenciales de un usuario desde el catálogo
 * (la arquitectura re-ejecutable que reemplaza al "diferencial congelado").
 *
 * - `dryRun` por defecto TRUE: devuelve antes/después sin escribir nada.
 * - Para aplicar: `{ dryRun: false }`. Al aplicar, recomputa también el índice
 *   oficial vía RPC `calcular_indice_golfers` y lo devuelve.
 *
 * Solo admin. La cuenta a recomputar va explícita en `userId` (no se infiere del
 * caller) para que sea una herramienta de operación, no una acción accidental.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!(await isAdmin(user?.id, supabase))) {
    return NextResponse.json({ error: 'No tienes permisos para acceder a este recurso' }, { status: 403 })
  }

  let body: { userId?: string; dryRun?: boolean; genero?: string | null }
  try {
    body = (await request.json()) ?? {}
  } catch {
    return NextResponse.json({ error: 'Body inválido (se espera JSON)' }, { status: 400 })
  }

  const userId = body.userId?.trim()
  if (!userId) {
    return NextResponse.json({ error: 'Falta userId' }, { status: 400 })
  }
  if (!isUuid(userId)) {
    return NextResponse.json({ error: 'userId debe ser un UUID' }, { status: 400 })
  }
  // Validar género explícito: un typo ('hombre', 'male') resolvería a un char que
  // no matchea y dejaría rondas sin tocar en silencio. Mejor fallar fuerte.
  if (body.genero != null && body.genero !== 'M' && body.genero !== 'F') {
    return NextResponse.json({ error: "genero debe ser 'M', 'F' o null" }, { status: 400 })
  }
  // Default seguro: dryRun salvo que se pida explícitamente aplicar.
  const dryRun = body.dryRun !== false

  const admin = createAdminClient()

  // Género: el del body si viene; si no, el del perfil (el resolver lo necesita
  // para desambiguar tees mismo-color M/F con ratings distintos).
  // El perfil se lee SIEMPRE, también con género en el body: un userId con typo recalcularía «ok» sobre nadie.
  // «No pude leer el perfil» no es «no tiene género»: con género null el resolver no desambigua tees
  // mismo-color M/F y, con dryRun:false, aplicaría diferenciales con el rating equivocado al índice.
  const { data: perfil, error: perfilError } = await admin.from('profiles').select('genero').eq('id', userId).maybeSingle()
  if (perfilError) {
    void captureError(perfilError, { context: 'admin.recompute-indice.genero', level: 'error', meta: { userId } })
    return NextResponse.json({ error: 'No pudimos leer el perfil. Intenta de nuevo; no se recalculó nada.' }, { status: 503 })
  }
  if (!perfil) return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })
  const genero = body.genero ?? perfil.genero ?? null

  const result = await recomputeRoundsFromCatalog(admin, userId, { dryRun, genero })

  // Al aplicar, el índice oficial lo recalcula el RPC desde la columna diferencial.
  let indiceGolfers: number | null = null
  let indiceNoLeido = false
  if (!dryRun) {
    const { error: rpcErr } = await admin.rpc('calcular_indice_golfers', { p_user_id: userId })
    if (rpcErr) {
      return NextResponse.json(
        { error: 'Recompute aplicado pero el RPC del índice falló', detalle: rpcErr.message, result },
        { status: 500 },
      )
    }
    // Ya se aplicó: una relectura fallida no es un 5xx, pero tampoco «quedó sin índice».
    const { data: prof, error: indiceError } = await admin.from('profiles').select('indice_golfers').eq('id', userId).maybeSingle()
    if (indiceError || !prof) {
      void captureError(indiceError ?? new Error('perfil sin fila al releer el índice'), { context: 'admin.recompute-indice.relectura', level: 'error', meta: { userId } })
      indiceNoLeido = true
    }
    indiceGolfers = prof?.indice_golfers ?? null
  }

  return NextResponse.json({ ok: true, userId, dryRun, genero, indiceGolfers, ...(indiceNoLeido && { indiceNoLeido }), result })
}
