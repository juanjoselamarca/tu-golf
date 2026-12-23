// src/lib/data/tournaments/borrar-inscrito.ts
//
// Borrar una inscripción antes de iniciar (no deja historial; con el torneo empezado se retira con WD). Todo pasa en
// UNA transacción en la base: `borrar_inscrito` (migración 20261223120000) toma los candados de la llave y de los
// grupos, valida que el torneo no haya empezado ni tenga grupos con tarjeta, desarma la llave si el inscrito está en
// ella y borra su fila. El cliente de servicio se salta el guarda `grupos_fijos_guard_inscrito`; por eso no se borra
// con un DELETE directo. El organizador vuelve a armar la llave desde la pestaña Llave. Solo servidor: `svc` es el
// cliente de servicio y quien llama ya pasó el permiso `players.manage`.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { rpcDeLaLlave } from './llave-reconciliar'

export const MENSAJES_BORRAR_INSCRITO = {
  empezado: 'El torneo ya empezó: retira al jugador con WD.',
  noEncontrado: 'Ese jugador no está inscrito en este torneo.',
} as const

export type ResultadoDeBorrarInscrito =
  | { ok: true; llaveDesarmada: boolean }
  | { ok: false; status: 404 | 409; error: string }

type RespuestaDeLaRpc = { borrado?: boolean; llave_desarmada?: boolean } | null

/** Borra al inscrito (desarmando la llave si está en ella). Lanza si la base falla por otra cosa (la ruta: 500). */
export async function borrarInscrito(
  svc: SupabaseClient,
  torneo: { id: string; status: string | null },
  playerId: string,
): Promise<ResultadoDeBorrarInscrito> {
  if (!torneoSinEmpezar(torneo.status)) return { ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado }

  const { data, error } = await rpcDeLaLlave<RespuestaDeLaRpc>(() =>
    svc.rpc('borrar_inscrito', { p_torneo: torneo.id, p_player: playerId }),
  )
  // P0003: empezó, o algún grupo ya tiene tarjeta (aunque el torneo siga abierto).
  if (error?.code === 'P0003') return { ok: false, status: 409, error: MENSAJES_BORRAR_INSCRITO.empezado }
  if (error?.code === 'P0002') return { ok: false, status: 404, error: MENSAJES_BORRAR_INSCRITO.noEncontrado }
  if (error) throw new Error(error.message ?? 'borrar_inscrito falló')
  if (!data?.borrado) return { ok: false, status: 404, error: MENSAJES_BORRAR_INSCRITO.noEncontrado }
  return { ok: true, llaveDesarmada: data.llave_desarmada === true }
}
