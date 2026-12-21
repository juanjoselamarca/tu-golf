// src/lib/data/tournaments/llave-decidir.ts
//
// Lo que decide el comité en un cruce de la llave de match play (plan docs/superpowers/plans/2026-12-19-llaves-match-play.md
// §5, «Decidir»): el desempate de un match AS al último hoyo (D1: nunca el anotador), el walkover y el retiro (la
// adjudicación manda sobre los golpes), y deshacer una decisión suya. Todo va por RPC bajo `bloquear_llave`
// (`adjudicar_desempate`, `avanzar_llave`, `deshacer_decision_del_cruce`) con reintento en deadlock, y después la llave se
// pone al día (`reconciliarLaLlave`). Un cruce desierto (los dos retirados) se resuelve con dos adjudicaciones, nunca
// con un lado vacío: aquí no se adjudica un cruce al que le falta un jugador.

import type { SupabaseClient } from '@supabase/supabase-js'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { FINALIZADO_STATUSES, torneoAceptaScores } from '@/golf/tournament-live-status'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { leerCrucesDeLaLlave, MENSAJE_TORNEO_SIN_LLAVE } from './llave'
import { leerTarjetasDeLosGrupos, reconciliarLaLlave, resultadoDeLaTarjeta, rpcDeLaLlave } from './llave-reconciliar'

/** Las decisiones que el comité toma a mano (las de `DECISIONES_DEL_CRUCE` que no salen solas: ni 'jugado' ni 'bye'). */
export const DECISIONES_DEL_COMITE = ['desempate', 'walkover', 'retiro'] as const
export type DecisionDelComite = (typeof DECISIONES_DEL_COMITE)[number]

export type PedidoDeDecidir =
  | { accion: 'adjudicar'; cruceId: string; decision: DecisionDelComite; ganador: string }
  | { accion: 'deshacer'; cruceId: string }

export type ResultadoDeDecidir =
  | { ok: true; cambio: boolean; llaveAlDia: boolean }
  | { ok: false; status: number; error: string }

export const MENSAJES_DECIDIR = {
  torneoSinJugar: 'La llave se decide con el torneo en juego.',
  cruceNoEncontrado: 'Ese match no es de esta llave.',
  sinRival: 'Este match todavía no tiene rival: se decide cuando lo tenga.',
  ganadorAjeno: 'El ganador tiene que ser uno de los dos jugadores del match.',
  otroGanador: 'Este match ya tiene ganador. Deshaz la decisión para cambiarla.',
  sinTarjeta: 'Este match no tiene tarjeta: el desempate se decide sobre un match jugado.',
  tarjetaAbierta: 'La tarjeta del match sigue abierta: ciérrala antes de decidir el desempate.',
  sinEmpate: 'El match no terminó empatado al último hoyo: no hay desempate que decidir.',
  deshacerJugado: 'Este resultado salió de la tarjeta: se corrige reabriendo su tarjeta.',
  deshacerBye: 'Un bye no se deshace: es parte del cuadro.',
  siguienteJugado: 'El match siguiente ya se empezó a jugar o está decidido: deshaz primero ese.',
  conDatos: 'La tarjeta del match siguiente tiene datos asociados y no se puede descartar.',
  llaveCambio: 'La llave cambió mientras decidías. Recarga e intenta de nuevo.',
  error: 'No se pudo guardar la decisión. Intenta de nuevo.',
} as const

const no = (status: number, error: string): ResultadoDeDecidir => ({ ok: false, status, error })

/**
 * Aplica la decisión del comité. `torneo` ya pasó el permiso de la ruta; `porUserId` queda en el cruce como quien
 * decidió. Lanza solo si una lectura falla (la ruta responde 500).
 */
export async function decidirCruce(
  svc: SupabaseClient,
  torneo: { id: string; status: string | null; bracket_mode?: string | null },
  pedido: PedidoDeDecidir,
  porUserId: string,
): Promise<ResultadoDeDecidir> {
  if (!juegaConLlave(torneo.bracket_mode)) return no(409, MENSAJE_TORNEO_SIN_LLAVE)
  if (!torneoAceptaScores(torneo.status) && !FINALIZADO_STATUSES.has(torneo.status ?? '')) return no(409, MENSAJES_DECIDIR.torneoSinJugar)

  const cruce = (await leerCrucesDeLaLlave(svc, torneo.id)).find((c) => c.id === pedido.cruceId)
  if (!cruce) return no(404, MENSAJES_DECIDIR.cruceNoEncontrado)

  let cambio: boolean
  if (pedido.accion === 'deshacer') {
    if (!cruce.ganador) return { ok: true, cambio: false, llaveAlDia: true }
    if (cruce.decision === 'jugado') return no(409, MENSAJES_DECIDIR.deshacerJugado)
    if (cruce.decision === 'bye') return no(409, MENSAJES_DECIDIR.deshacerBye)
    const { data, error } = await rpcDeLaLlave(() => svc.rpc('deshacer_decision_del_cruce', { p_match_id: cruce.id }))
    if (error?.code === 'P0003') return no(409, MENSAJES_DECIDIR.siguienteJugado)
    if (error) throw new Error(error.message ?? 'deshacer_decision_del_cruce falló')
    const res = (data ?? {}) as { cambio?: boolean; motivo?: string | null }
    if (res.motivo === 'con-datos') return no(409, MENSAJES_DECIDIR.conDatos)
    cambio = !!res.cambio
  } else {
    if (!cruce.a || !cruce.b) return no(409, MENSAJES_DECIDIR.sinRival)
    if (pedido.ganador !== cruce.a && pedido.ganador !== cruce.b) return no(400, MENSAJES_DECIDIR.ganadorAjeno)
    if (cruce.ganador) {
      // El mismo ganador con la misma decisión es un reintento (doble toque, red): nada que hacer.
      if (cruce.ganador === pedido.ganador && cruce.decision === pedido.decision) return { ok: true, cambio: false, llaveAlDia: true }
      return no(409, MENSAJES_DECIDIR.otroGanador)
    }
    let rpc: { nombre: string; args: Record<string, unknown> }
    if (pedido.decision === 'desempate') {
      // D1: solo un match terminado AS con la tarjeta cerrada (lo dice el motor, la misma cadena que avanza la llave).
      const tarjeta = cruce.groupId ? (await leerTarjetasDeLosGrupos(svc, [cruce.groupId])).get(cruce.groupId) : undefined
      if (!tarjeta) return no(409, MENSAJES_DECIDIR.sinTarjeta)
      if (!esRondaCerrada(tarjeta.estado)) return no(409, MENSAJES_DECIDIR.tarjetaAbierta)
      const { resultado } = await resultadoDeLaTarjeta(svc, cruce, tarjeta)
      if (resultado?.estado !== 'empate') return no(409, MENSAJES_DECIDIR.sinEmpate)
      rpc = { nombre: 'adjudicar_desempate', args: { p_match_id: cruce.id, p_ganador: pedido.ganador, p_ronda_id: tarjeta.rondaId, p_por: porUserId } }
    } else {
      rpc = {
        nombre: 'avanzar_llave',
        args: { p_match_id: cruce.id, p_ganador: pedido.ganador, p_decision: pedido.decision, p_resultado: null, p_por: porUserId },
      }
    }
    const { data, error } = await rpcDeLaLlave(() => svc.rpc(rpc.nombre, rpc.args))
    // P0003: entre la lectura y el candado otro decidió el cruce o la tarjeta se reabrió.
    if (error?.code === 'P0003') return no(409, MENSAJES_DECIDIR.llaveCambio)
    if (error) throw new Error(error.message ?? `${rpc.nombre} falló`)
    cambio = (data as { cambio?: boolean } | null)?.cambio !== false
  }

  // La decisión ya quedó; si poner al día la llave falla, la próxima pasada lo hace (idempotente).
  const alDia = await reconciliarLaLlave(svc, torneo.id)
  return { ok: true, cambio, llaveAlDia: alDia.ok }
}

/** El cruce de la llave embebido en la lectura de un grupo (`tournament_groups → tournament_bracket_matches`). */
export type CruceDelGrupo = { id: string; ganador_player_id: string | null; decision: string | null }

/** Lo que se embebe en la lectura de un grupo para saber si su tarjeta decidió un cruce (`deshacerLaDecisionAlReabrir`). */
export const CRUCE_DEL_GRUPO_EMBED = 'tournament_bracket_matches(id, ganador_player_id, decision)'

/**
 * Reabrir la tarjeta de un cruce que ya avanzó: el resultado que la tarjeta decidió ('jugado', o el desempate atado a
 * ella) se deshace, solo si el match siguiente no tiene juego (`deshacer_decision_del_cruce`: P0003 si ya lo tiene).
 * Walkover y retiro no: la adjudicación manda sobre los golpes. Al cerrarse de nuevo la tarjeta, la llave avanza con
 * el resultado corregido. Quien llama ya reabrió la tarjeta (así ninguna reconciliación la ve cerrada sin ganador y la
 * vuelve a avanzar con el resultado viejo) y la vuelve a cerrar si esto responde 'siguiente-jugado'. Lanza si la base falla.
 */
export async function deshacerLaDecisionAlReabrir(
  svc: SupabaseClient,
  cruce: CruceDelGrupo | null,
): Promise<'sin-cambio' | 'deshecha' | 'siguiente-jugado'> {
  if (!cruce?.ganador_player_id || (cruce.decision !== 'jugado' && cruce.decision !== 'desempate')) return 'sin-cambio'
  const { data, error } = await rpcDeLaLlave(() => svc.rpc('deshacer_decision_del_cruce', { p_match_id: cruce.id }))
  if (error?.code === 'P0003') return 'siguiente-jugado'
  if (error) throw new Error(error.message ?? 'deshacer_decision_del_cruce falló')
  // La tarjeta del siguiente tiene datos asociados: tampoco se puede soltar, igual que si se hubiera jugado.
  return (data as { motivo?: string | null } | null)?.motivo === 'con-datos' ? 'siguiente-jugado' : 'deshecha'
}
