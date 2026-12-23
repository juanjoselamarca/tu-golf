// src/lib/api/gestion-en-juego.ts
//
// Lo HTTP de la gestión de inscritos con el torneo en juego (#814 · PR3), compartido por las rutas
//   PUT    /api/torneos/[slug]/players/[playerId]/grupo
//   DELETE /api/torneos/[slug]/players/[playerId]
//   POST   /api/torneos/[slug]/players  (con `groupId`)
//   POST   /api/torneos/[slug]/grupos            (#814 · PR4)
//   DELETE /api/torneos/[slug]/grupos/[groupId]  (#814 · PR4)
// Auth: sesión + el permiso del torneo que pide cada ruta (dueño o miembro con ese permiso). Escribe con service role
// vía `colocarInscrito`.

import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { TORNEO_PARA_EDITAR_SELECT, type TorneoParaEditar } from '@/lib/data/tournaments/editarHandicapInscrito'
import type { ResultadoColocar } from '@/lib/data/tournaments/colocarInscrito'
import type { ResultadoGrupoEnJuego } from '@/lib/data/tournaments/grupoEnJuego'
import type { TournamentPermission } from '@/golf/torneo/permissions'
import { denyWithoutPermission } from '@/lib/api/tournament-access'
import { leerConColumnaOpcional } from '@/lib/data/pg-errors'

export type TorneoDelOrganizador =
  | { ok: true; svc: SupabaseClient; torneo: TorneoParaEditar; userId: string }
  | { ok: false; respuesta: NextResponse }

/**
 * Tope de cambios del organizador sobre sus inscritos (grupo, tee, hándicap), por tipo de cambio, cada 10 minutos:
 * holgado para armar o corregir un torneo entero (un cambio por inscrito), frena un bucle. Fuente única de las rutas
 * del panel: con un tope propio de 30 por hora, el tee del inscrito 31 respondía 429 al armar dos torneos seguidos.
 */
export const CAMBIOS_POR_VENTANA = 120
export const VENTANA_MS = 10 * 60 * 1000
/** Lo que el panel le muestra al organizador cuando se pasa del tope. */
export const MENSAJE_DEMASIADOS_CAMBIOS = 'Demasiados cambios seguidos. Espera unos minutos y vuelve a intentar.'

/** Tope de cambios y torneo (por slug) si el usuario tiene `permission`. La ruta ya validó la sesión con `auth.getUser()`. */
export async function torneoDelOrganizador(
  slug: string,
  user: { id: string },
  permission: TournamentPermission,
  /** `limitar: false` = una LECTURA del panel (GET de la llave): no gasta el tope de cambios del organizador. */
  { limitar = true }: { limitar?: boolean } = {},
): Promise<TorneoDelOrganizador> {

  const rl = limitar ? checkRateLimit(`gestion-en-juego:${user.id}`, CAMBIOS_POR_VENTANA, VENTANA_MS) : null
  if (rl && !rl.allowed) {
    return {
      ok: false,
      respuesta: NextResponse.json(
        { error: MENSAJE_DEMASIADOS_CAMBIOS },
        { status: 429, headers: rateLimitHeaders(rl) },
      ),
    }
  }

  const svc = createAdminClient()
  const torneo = await leerTorneoParaColocar(svc, slug)
  if (torneo === 'error') return { ok: false, respuesta: NextResponse.json({ error: 'No se pudo leer el torneo. Intenta de nuevo.' }, { status: 500 }) }
  if (!torneo) return { ok: false, respuesta: NextResponse.json({ error: 'Torneo no encontrado' }, { status: 404 }) }
  const denied = await denyWithoutPermission(svc, torneo, user.id, permission, {
    context: 'api.gestion-en-juego.acceso',
    forbiddenBody: { error: 'No tienes permiso para hacer este cambio en el torneo' },
  })
  if (denied) return { ok: false, respuesta: denied }
  return { ok: true, svc, torneo, userId: user.id }
}

/** El torneo con lo que necesita `colocarInscrito` (formato, estado, rondas, equipo). */
export async function leerTorneoParaColocar(svc: SupabaseClient, slug: string): Promise<TorneoParaEditar | null | 'error'> {
  // Con `bracket_mode` si la base la tiene (`colocarInscrito` decide la llave con él) y `stableford_points` (la tarjeta
  // de un grupo nuevo copia los puntos propios del torneo). Sin la columna, ningún torneo tiene llave ni puntos
  // propios: quedan null, no undefined (así no se vuelven a leer).
  const leer = (cols: string) => svc.from('tournaments').select(cols).eq('slug', slug).maybeSingle()
  const { data, error } = await leerConColumnaOpcional(
    (cols) => leerConColumnaOpcional(leer, cols, 'stableford_points'),
    TORNEO_PARA_EDITAR_SELECT,
    'bracket_mode',
  )
  if (error) {
    void captureError(error, { context: 'gestion-en-juego.leer-torneo', level: 'error', meta: { slug } })
    return 'error'
  }
  if (!data) return null
  const torneo = data as unknown as TorneoParaEditar
  return { ...torneo, bracket_mode: torneo.bracket_mode ?? null, stableford_points: torneo.stableford_points ?? null }
}

/** HTTP de un `ResultadoColocar` fallido: 404 si no existe, 500 si falló, 409 para todo lo demás (regla o carrera). */
export function estadoHttpDeColocar(res: Exclude<ResultadoColocar, { ok: true }>): number {
  if (res.motivo === 'no-existe' || res.motivo === 'grupo-no-existe') return 404
  if (res.motivo === 'error') return 500
  return 409
}

/** Cuerpo de un `ResultadoColocar` fallido: `codigo` para la UI (PR5), `error` con el copy del mapa único. */
export function cuerpoDeColocarFallido(res: Exclude<ResultadoColocar, { ok: true }>) {
  return {
    error: res.mensaje,
    codigo: res.motivo,
    ofreceRetirar: res.ofreceRetirar,
    ...('golpes' in res ? { golpes: res.golpes } : {}),
    // Conflicto: otro cambio ganó la carrera; la UI recarga y el organizador reintenta.
    ...(res.motivo === 'conflicto' || res.motivo === 'cambio-el-origen' ? { reintentar: true } : {}),
  }
}

/** La respuesta completa de un `ResultadoColocar`. */
export function respuestaDeColocar(res: ResultadoColocar): NextResponse {
  if (res.ok) return NextResponse.json(res)
  return NextResponse.json(cuerpoDeColocarFallido(res), { status: estadoHttpDeColocar(res) })
}

/** La respuesta de un `ResultadoGrupoEnJuego`: `exito` si salió (201 al crear), 404/500/409 como `estadoHttpDeColocar`. */
export function respuestaDeGrupo(res: ResultadoGrupoEnJuego, exito: 200 | 201): NextResponse {
  if (res.ok) return NextResponse.json(res, { status: exito })
  const status = res.motivo === 'grupo-no-existe' ? 404 : res.motivo === 'error' ? 500 : 409
  return NextResponse.json({ error: res.mensaje, codigo: res.motivo }, { status })
}
