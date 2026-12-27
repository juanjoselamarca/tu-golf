// src/lib/data/tournaments/reclamar-invitado.ts
//
// El invitado de un torneo que creó cuenta se queda con su jugador (`/guest-claim`). Quien llama ya probó, con el
// token del invitado, que el `guestId` es de este dispositivo.

import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { start } from 'workflow/api'
import { CLOSED_ROUND_STATUSES } from '@/golf/tournament-rounds'
import { captureError } from '@/lib/error-tracking'
import { guardarRondas, historialDelReclamo } from './historial-del-cierre'

export type ResultadoDelReclamo =
  | { ok: true; playerId: string }
  | { ok: false; motivo: 'sin_torneo' | 'sin_jugador' | 'ya_reclamado' | 'ya_inscrito' }

/** Lanza si la base falla: «no pude leer» no es «no existe». */
export async function reclamarJugadorInvitado(
  admin: SupabaseClient,
  { slug, guestId, userId }: { slug: string; guestId: string; userId: string },
): Promise<ResultadoDelReclamo> {
  const { data: torneo, error: errorTorneo } = await admin
    .from('tournaments').select('id').eq('slug', slug).maybeSingle()
  if (errorTorneo) throw errorTorneo
  if (!torneo) return { ok: false, motivo: 'sin_torneo' }

  const { data: jugador, error: errorJugador } = await admin
    .from('players')
    .select('id, player_name, user_id')
    .eq('tournament_id', torneo.id)
    .eq('pending_user_id', guestId)
    .maybeSingle()
  if (errorJugador) throw errorJugador
  if (!jugador) return { ok: false, motivo: 'sin_jugador' }
  if (jugador.user_id != null) return { ok: false, motivo: 'ya_reclamado' }

  const { data: yaInscrito, error: errorInscrito } = await admin
    .from('players').select('id').eq('tournament_id', torneo.id).eq('user_id', userId).maybeSingle()
  if (errorInscrito) throw errorInscrito
  if (yaInscrito) return { ok: false, motivo: 'ya_inscrito' }

  // La constraint players_identity_check exige exactamente uno de user_id/pending_user_id.
  const { error: errorVinculo } = await admin
    .from('players').update({ user_id: userId, pending_user_id: null }).eq('id', jugador.id)
  if (errorVinculo) throw errorVinculo

  if (jugador.player_name) await nombrarPerfilSinNombre(admin, userId, jugador.player_name)
  await llevarRondasCerradasAlHistorial(admin, jugador.id)
  return { ok: true, playerId: jugador.id }
}

/** Un perfil recién creado sin nombre hereda el que usó de invitado. No frena el reclamo. */
async function nombrarPerfilSinNombre(admin: SupabaseClient, userId: string, nombre: string): Promise<void> {
  const { data: perfil } = await admin.from('profiles').select('name').eq('id', userId).maybeSingle()
  if (perfil && !perfil.name) await admin.from('profiles').update({ name: nombre }).eq('id', userId)
}

/**
 * Las tarjetas que cerró siendo invitado no llegaron a ningún historial: `guardarRondaDeTorneoEnHistorial` no guarda
 * las de un jugador sin cuenta. La app le decía «Tu ronda como invitado ahora está en tu perfil» y no estaba.
 *
 * Se leen DESPUÉS de vincular la cuenta: si la tarjeta se cierra al mismo tiempo, o la ve esta lectura o el cierre ya
 * ve la cuenta. No lanza: el jugador ya es suyo, y repetir el reclamo respondería que no existe.
 */
async function llevarRondasCerradasAlHistorial(admin: SupabaseClient, playerId: string): Promise<void> {
  const { data, error } = await admin
    .from('rounds').select('id').eq('player_id', playerId).in('status', [...CLOSED_ROUND_STATUSES])
  if (error) {
    void captureError(error, { context: 'guest-claim.rondas-cerradas', meta: { playerId } })
    return
  }
  const ids = ((data ?? []) as Array<{ id: string }>).map(r => r.id)
  if (ids.length === 0) return
  await start(historialDelReclamo, [ids]).catch((e: unknown) => {
    void captureError(e, { context: 'guest-claim.historial', meta: { playerId } })
    after(() => guardarRondas(ids))
  })
}
