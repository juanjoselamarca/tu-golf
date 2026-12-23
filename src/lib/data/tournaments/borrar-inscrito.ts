// src/lib/data/tournaments/borrar-inscrito.ts
//
// Borrar una inscripción antes de iniciar (no deja historial; con el torneo empezado se retira con WD). Si el inscrito
// está en la llave, la base no deja borrarlo (FK de los cruces, 23503) y re-armar no lo saca (el armado toma a todos
// los aprobados): primero se desarma la llave (`desarmar_llave`, migración 20261223120000) y después se borra. El
// organizador la vuelve a armar desde la pestaña Llave. Solo servidor: `svc` es el cliente de servicio y quien llama
// ya pasó el permiso `players.manage`.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { esErrorGruposFijos } from './groups'
import { leerCrucesDeLaLlave } from './llave'
import { esJugadorEnLaLlave } from './llave-errores'
import { rpcDeLaLlave } from './llave-reconciliar'

export const MENSAJES_BORRAR_INSCRITO = {
  empezado: 'El torneo ya empezó: retira al jugador con WD.',
  llaveCambio: 'La llave cambió mientras borrabas. Intenta de nuevo.',
  noEncontrado: 'Ese jugador no está inscrito en este torneo.',
} as const

export type ResultadoDeBorrarInscrito =
  | { ok: true; llaveDesarmada: boolean }
  | { ok: false; status: 404 | 409; error: string }

/** Borra al inscrito (desarmando antes la llave si está en ella). Lanza si la base falla por otra cosa (la ruta: 500). */
export async function borrarInscrito(
  svc: SupabaseClient,
  torneo: { id: string; status: string | null },
  playerId: string,
): Promise<ResultadoDeBorrarInscrito> {
  if (!torneoSinEmpezar(torneo.status)) return { ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado }

  const enLaLlave = (await leerCrucesDeLaLlave(svc, torneo.id)).some((c) => c.a === playerId || c.b === playerId)
  if (enLaLlave) {
    const { error } = await rpcDeLaLlave(() => svc.rpc('desarmar_llave', { p_torneo: torneo.id }))
    if (error?.code === 'P0003') return { ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado }
    if (error) throw new Error(error.message ?? 'desarmar_llave falló')
  }

  const { data, error } = await svc.from('players').delete().eq('id', playerId).eq('tournament_id', torneo.id).select('id')
  if (error && esErrorGruposFijos(error.message)) return { ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado }
  // Entre desarmar y borrar alguien volvió a armar la llave con él: no se borra nada más; que lo intente de nuevo.
  if (esJugadorEnLaLlave(error)) return { ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.llaveCambio }
  if (error) throw new Error(error.message)
  if ((data ?? []).length === 0) return { ok: false, status: 404, error: MENSAJES_BORRAR_INSCRITO.noEncontrado }
  return { ok: true, llaveDesarmada: enLaLlave }
}
