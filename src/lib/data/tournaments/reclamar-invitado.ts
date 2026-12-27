// src/lib/data/tournaments/reclamar-invitado.ts
//
// El invitado de un torneo que creó cuenta se queda con su jugador (`/guest-claim`). Quien llama ya probó, con el
// token del invitado, que el `guestId` es de este dispositivo.

import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { start } from 'workflow/api'
import { captureError } from '@/lib/error-tracking'
import { guardarRondasDelReclamo, historialDelReclamo } from './historial-del-cierre'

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

  // La constraint players_identity_check exige exactamente uno de user_id/pending_user_id. El filtro por
  // pending_user_id: si otra cuenta lo reclamó entre medio, no se lo quita.
  const { data: vinculado, error: errorVinculo } = await admin
    .from('players').update({ user_id: userId, pending_user_id: null })
    .eq('id', jugador.id).eq('pending_user_id', guestId).select('id')
  if (errorVinculo) throw errorVinculo
  if (vinculado?.length !== 1) return { ok: false, motivo: 'ya_reclamado' }

  if (jugador.player_name) await nombrarPerfilSinNombre(admin, userId, jugador.player_name)
  await llevarRondasCerradasAlHistorial(jugador.id)
  return { ok: true, playerId: jugador.id }
}

/** Un perfil recién creado sin nombre hereda el que usó de invitado. No frena el reclamo. */
async function nombrarPerfilSinNombre(admin: SupabaseClient, userId: string, nombre: string): Promise<void> {
  const { data: perfil } = await admin.from('profiles').select('name').eq('id', userId).maybeSingle()
  if (perfil && !perfil.name) await admin.from('profiles').update({ name: nombre }).eq('id', userId)
}

/**
 * Las tarjetas (`rounds`) que se cerraron cuando era invitado no llegaron a ningún historial:
 * `guardarRondaDeTorneoEnHistorial` no guarda las de un jugador sin cuenta. La app le decía «Tu ronda como invitado
 * ahora está en tu perfil» y no estaba. OJO: no cubre las tarjetas de grupo (`ronda_libre_jugadores`), que el reclamo
 * todavía no vincula a la cuenta.
 *
 * Va DESPUÉS de vincular la cuenta: si la tarjeta se cierra al mismo tiempo, o la ve el workflow o el cierre ya ve la
 * cuenta. No lanza: el jugador ya es suyo, y repetir el reclamo respondería que no existe.
 */
async function llevarRondasCerradasAlHistorial(playerId: string): Promise<void> {
  await start(historialDelReclamo, [playerId]).catch((e: unknown) => {
    void captureError(e, { context: 'guest-claim.historial', meta: { playerId } })
    after(() => guardarRondasDelReclamo(playerId))
  })
}
