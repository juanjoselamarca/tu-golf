import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { applyDefaultTeeToRounds } from '@/lib/data/recompute-tee-rounds'
import { extractTeeColor } from '@/golf/courses/tee-resolver'
import { teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import { opcionesDeTeeParaElGenero } from '@/golf/courses/tee-colors'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/** «negro, azul, blanco o rojo»: los colores que la pantalla le ofrece a ese género. */
function coloresEnPalabras(genero: string | null): string {
  const colores = opcionesDeTeeParaElGenero(genero).map((o) => o.color)
  return `${colores.slice(0, -1).join(', ')} o ${colores.at(-1)}`
}

/**
 * Guarda el color de tee por defecto del usuario (preguntado una sola vez) y
 * recomputa sus tarjetas viejas sin tee con ese color → CR/slope del catálogo +
 * re-índice. Punto 3 de import-hardening.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión.' }, { status: 401 })

  // Rate limit: 5 per hour (triggers expensive recompute)
  const rl = checkRateLimit(`default-tee:${user.id}`, 5, 60 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Demasiados intentos. Intenta más tarde.' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  // `null` o una lista son JSON válido: sin este guard `body.color` reventaba en un 500.
  const raw: unknown = await req.json().catch(() => undefined)
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return NextResponse.json({ error: 'Body inválido.' }, { status: 400 })
  }
  const body = raw as { color?: unknown; genero?: unknown }

  // Normaliza (blue→azul, Blanca→blanco…) y valida contra las opciones de la pantalla.
  const color = extractTeeColor(typeof body.color === 'string' ? body.color : null)
  if (!color || !opcionesDeTeeParaElGenero(null).some((o) => o.color === color)) {
    return NextResponse.json({ error: `Elige un color: ${coloresEnPalabras(null)}.` }, { status: 400 })
  }

  // Género opcional ('M'=varones / 'F'=damas) para desambiguar tees del mismo
  // color por género.
  const generoRaw = typeof body.genero === 'string' ? body.genero.trim().toUpperCase() : ''
  const genero = generoRaw === 'M' || generoRaw === 'F' ? generoRaw : null
  // Rojo es solo de damas (`tee-solo-damas.ts`): un varón no puede dejarlo como su tee habitual.
  if (teeNoExisteParaElGenero(color, genero)) {
    return NextResponse.json({ error: `El rojo es tee de damas. Elige ${coloresEnPalabras(genero)}.` }, { status: 400 })
  }

  // 1. Guardar la preferencia.
  const { error: upErr } = await supabase
    .from('profiles')
    .update({ default_tee_color: color, ...(genero ? { genero } : {}) })
    .eq('id', user.id)
  if (upErr) {
    captureError(upErr, { context: 'perfil.default-tee.update' })
    return NextResponse.json({ error: 'No pudimos guardar tu preferencia.' }, { status: 500 })
  }

  // 2. Recomputar las tarjetas viejas sin tee + re-índice (best-effort: si esto
  //    falla, la preferencia ya quedó guardada y las próximas importaciones la usan).
  let recomputed = 0
  try {
    // Género efectivo: el recién enviado manda (los dos clientes siempre lo mandan); si no vino, el del perfil. Con la
    // relectura fallando no se recalcula sin género: las tarjetas de canchas con el mismo color para damas y varones
    // quedarían sin rating, y esta pregunta se hace una sola vez.
    let generoEfectivo: string | null = genero
    let generoConocido = genero !== null
    if (!generoConocido) {
      const { data: prof, error: profErr } = await supabase.from('profiles').select('genero').eq('id', user.id).maybeSingle()
      if (profErr) {
        captureError(profErr, { context: 'perfil.default-tee.genero', level: 'warning', userId: user.id })
      } else {
        generoEfectivo = (prof?.genero as string | null | undefined) ?? null
        generoConocido = true
      }
    }
    if (generoConocido) {
      recomputed = await applyDefaultTeeToRounds(supabase, user.id, color, generoEfectivo)
      if (recomputed > 0) {
        const { error: idxErr } = await supabase.rpc('calcular_indice_golfers', { p_user_id: user.id })
        // Las tarjetas ya quedaron con su rating; el índice se pone al día con la próxima ronda guardada.
        if (idxErr) captureError(idxErr, { context: 'perfil.default-tee.indice', userId: user.id, meta: { recomputed } })
      }
    }
  } catch (e) {
    captureError(e, { context: 'perfil.default-tee.recompute' })
  }

  return NextResponse.json({ ok: true, color, recomputed })
}
