// ─── Capa de datos — escritura de puntajes / cierre de ronda libre ───────────
//
// ÚNICO punto por el que el cliente guarda puntajes (individuales o de equipo)
// o finaliza una ronda libre. Lo usan el scorer individual (useScoreSave,
// auto-sync, flush al desmontar), el scorer de grupo/admin (score-grupo,
// incluidos scramble/foursome) y useFinalizeRonda.
//
// Por qué existe: cada camino de escritura tenía su propio `supabase.rpc(...)`
// y sólo UNO avisaba a quienes siguen la ronda (push). La ronda 4YDC3G del
// 25-sep era admin_mode → score-grupo → nunca llegó un push (review PR #449,
// C1). Acá el aviso sale junto con el guardado, para todos los caminos. Un
// canario (src/__tests__/canary-ronda-libre-write-paths.test.ts) falla si
// alguien vuelve a llamar las RPC o a cerrar la ronda por fuera.

import type { PostgrestError } from '@supabase/supabase-js'
import { triggerRoundUpdatePush } from '@/lib/round-notifications'
import type { ScoreSkins } from '@/golf/formats/skins/motor'
import type { QuitarConcesion } from '@/golf/formats/match-play'
import { esRechazoDelCierre, ANOTADOR_DESACTIVADO_DETAIL, RONDA_ERRCODE } from '@/lib/data/ronda-libre-cierre'
import { conTimeout } from '@/lib/red/con-timeout'
import { esFuncionInexistente } from '@/lib/data/funcion-inexistente'

// Plazo de un guardado de score (y del cierre y el descarte de la ronda): vive en la fuente única de plazos.
import { PLAZO_GUARDADO_MS } from '@/lib/red/plazos'

// El servidor descarta un guardado de este dispositivo si ya aplicó uno con
// secuencia igual o mayor (`p_seq`, `p_dispositivo`). Fuente única del id y de
// la secuencia (la comparte el scorer del torneo): `@/lib/red/orden-guardado`.
import { DISPOSITIVO_GUARDADO as DISPOSITIVO, nuevaSecuencia } from '@/lib/red/orden-guardado'
export { nuevaSecuencia }

// Código del error sintético de "venció el plazo": vive en ronda-libre-cierre (lo usa `rechazoQuePuedeSerSesion`).
export { ERRCODE_SIN_RESPUESTA } from '@/lib/data/ronda-libre-cierre'
import { ERRCODE_SIN_RESPUESTA } from '@/lib/data/ronda-libre-cierre'

/** Corre la RPC con plazo; red caída o timeout vuelven como error (nunca lanza). */
async function rpcConPlazo(llamada: () => RpcResult): Promise<{ data?: unknown; error: PostgrestError | null }> {
  try {
    return await conTimeout(llamada(), PLAZO_GUARDADO_MS)
  } catch (e) {
    return {
      error: {
        name: 'PostgrestError',
        code: ERRCODE_SIN_RESPUESTA,
        message: e instanceof Error ? e.message : String(e),
        details: '',
        hint: '',
      } as unknown as PostgrestError,
    }
  }
}

type RpcResult = PromiseLike<{ data?: unknown; error: PostgrestError | null }>

/**
 * ¿La RPC de golpes respondió el centinela de la tarjeta de torneo (migración 20261201100000, rama 'tarde')? El
 * servidor guardó los golpes como tardíos sin tocar la tarjeta: NO es un guardado.
 */
export function esCentinelaDeAnotadorDesactivado(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as Record<string, unknown>).anotador_desactivado === true
}

/** El centinela como error sintético P0003 (`esRechazoDeAnotadorDesactivado`): quien guarda lo trata como rechazo. */
function errorDeAnotadorDesactivado(): PostgrestError {
  return {
    name: 'PostgrestError',
    code: RONDA_ERRCODE.FORBIDDEN,
    message: 'anotador desactivado',
    details: ANOTADOR_DESACTIVADO_DETAIL,
    hint: '',
  } as unknown as PostgrestError
}

/** Resultado de una RPC de golpes: el centinela pasa a error sintético (y no se avisa a los seguidores: nada cambió). */
function resultadoDeGolpes(r: { data?: unknown; error: PostgrestError | null }): PostgrestError | null {
  if (r.error) return r.error
  return esCentinelaDeAnotadorDesactivado(r.data) ? errorDeAnotadorDesactivado() : null
}

/**
 * `p_turno` solo si el teléfono conoce el turno de la tarjeta de torneo (`turnoDeLaCola`). Sin él la RPC usa su
 * DEFAULT NULL (= anotador vigente, como una app sin turno): las rondas libres no cambian su llamada.
 */
function conTurno(args: Record<string, unknown>, turno: number | null | undefined): Record<string, unknown> {
  return turno == null ? args : { ...args, p_turno: turno }
}

/**
 * Lo mínimo que necesitamos del cliente (browser o server, con o sin RLS).
 * Sólo RPCs: sin `from(...)` a propósito — el cliente no escribe tablas de
 * ronda libre directo (P0 RLS 29-sep-2026; los RPCs deciden quién puede).
 */
export interface RondaLibreWriteClient {
  rpc: (
    fn:
      | 'upsert_ronda_libre_scores'
      | 'upsert_ronda_equipos_scores'
      | 'finalizar_ronda_libre'
      | 'marcar_puntito_ronda_libre'
      | 'marcar_retiro_ronda_libre'
      | 'marcar_drive_equipo',
    args: Record<string, unknown>,
  ) => RpcResult
}

function toJsonbDelta<V extends number | string>(delta: Record<string | number, V>): Record<string, V> {
  const out: Record<string, V> = {}
  for (const [k, v] of Object.entries(delta)) out[String(k)] = v  // claves string para JSONB
  return out
}

export interface SaveScoresInput {
  codigo: string
  jugadorId: string
  /**
   * hoyo → golpes. Se mergea server-side (`scores || delta`), nunca reemplaza. En un skins, un hoyo puede llevar `'X'`
   * («Fuera del hoyo»): la RPC la guarda en `fuera_del_hoyo` y borra los golpes de ese hoyo (y al revés).
   * `QUITAR_CONCESION` (deshacer «Gana el hoyo»): la RPC borra el CONCEDE de ese hoyo y nada más.
   */
  delta: Record<string | number, ScoreSkins | QuitarConcesion>
  /** De `nuevaSecuencia()`, para reintentar el mismo contenido. Sin ella, cada llamada es un guardado nuevo. */
  seq?: number
  /** Turno del anotador con que se anotaron estos golpes (tarjeta de torneo, `turnoDeLaCola`). */
  turno?: number | null
}

/**
 * Guarda el delta de puntajes de un jugador (merge atómico en la RPC, audit
 * 2026-05-17 P0 #1) y, si salió bien, avisa a quienes siguen la ronda. El
 * jugadorId viaja con el aviso: un invitado sin cuenta prueba con él que anota
 * en la ronda. Devuelve el error de la RPC tal cual (P0002 = ronda finalizada); el centinela de la tarjeta de
 * torneo vuelve como error sintético `ANOTADOR_DESACTIVADO_DETAIL` (los golpes quedaron como tardíos).
 */
export async function saveRondaLibreScores(
  supabase: RondaLibreWriteClient,
  input: SaveScoresInput,
): Promise<{ error: PostgrestError | null }> {
  const error = resultadoDeGolpes(await rpcConPlazo(() => supabase.rpc('upsert_ronda_libre_scores', conTurno({
    p_jugador_id: input.jugadorId,
    p_codigo: input.codigo,
    p_delta: toJsonbDelta(input.delta),
    p_seq: input.seq ?? nuevaSecuencia(),
    p_dispositivo: DISPOSITIVO,
  }, input.turno))))
  if (!error) triggerRoundUpdatePush(input.codigo, { jugadorId: input.jugadorId })
  return { error: error ?? null }
}

export interface SaveEquipoScoresInput {
  codigo: string
  equipoId: string
  delta: Record<string | number, number>
  /** Un jugador del equipo: con él un invitado sin cuenta prueba que anota en la ronda. */
  jugadorId?: string
  /** Turno del anotador con que se anotaron estos golpes (tarjeta de torneo, `turnoDeLaCola`). */
  turno?: number | null
}

/** Scramble / foursome: el score compartido vive en ronda_equipos. Mismo aviso y mismo centinela. */
export async function saveRondaEquiposScores(
  supabase: RondaLibreWriteClient,
  input: SaveEquipoScoresInput,
): Promise<{ error: PostgrestError | null }> {
  const error = resultadoDeGolpes(await rpcConPlazo(() => supabase.rpc('upsert_ronda_equipos_scores', conTurno({
    p_equipo_id: input.equipoId,
    p_codigo: input.codigo,
    p_delta: toJsonbDelta(input.delta),
    p_seq: nuevaSecuencia(),
    p_dispositivo: DISPOSITIVO,
  }, input.turno))))
  if (!error) triggerRoundUpdatePush(input.codigo, { jugadorId: input.jugadorId })
  return { error: error ?? null }
}

/**
 * Cierra la ronda por el RPC `finalizar_ronda_libre` (única puerta: valida
 * quién puede y solo cierra si sigue en_curso) y, si ESTA llamada la cerró,
 * empuja el "Resultado final" a quienes la siguen. Si otro dispositivo ganó la
 * carrera (`finalizada: false`), ese ya avisó: no se duplica el push.
 * Error de transporte (la respuesta se perdió: no sabemos si cerró) → se
 * empuja igual: el servidor lee el estado real de la ronda y sólo manda el
 * final a quien todavía no lo recibió. Un rechazo del RPC (errcode propio)
 * no empuja.
 * `jugadorId`: quien finaliza sin cuenta (invitado) prueba con él que
 * participa — sin eso el servidor responde 401 y el aviso nunca sale.
 * `selloTardios`: el sello de tardíos pintado en pantalla (`useRondaGrupoData.selloPintado`; null = pintó sin
 * sello). Si el organizador usó tardíos después, el servidor no cierra (P0005, `esRechazoPorTardiosUsados`).
 * `undefined` = no se mira. Sin la migración aplicada (PGRST202) se cierra como antes, sin el parámetro.
 */
export async function finalizarRondaLibre(
  supabase: RondaLibreWriteClient,
  codigo: string,
  opts: { jugadorId?: string; selloTardios?: string | null } = {},
): Promise<{ finalizada: boolean; error: PostgrestError | null }> {
  const conSello = opts.selloTardios !== undefined
  let { data, error } = await rpcConPlazo(() => supabase.rpc('finalizar_ronda_libre', conSello
    ? { p_codigo: codigo, p_sello_tardios: opts.selloTardios ?? '-infinity' }
    : { p_codigo: codigo }))
  if (conSello && esFuncionInexistente(error)) {
    ({ data, error } = await rpcConPlazo(() => supabase.rpc('finalizar_ronda_libre', { p_codigo: codigo })))
  }
  const rechazado = esRechazoDelCierre(error)
  const finalizada = !error && data === true
  if (finalizada || (error && !rechazado)) triggerRoundUpdatePush(codigo, { force: true, jugadorId: opts.jugadorId })
  return { finalizada, error: error ?? null }
}

// ─── Timba libre: puntos especiales y retiros ─────────────────────────────────
// Mismo camino que los golpes: RPC con plazo, secuencia por dispositivo (`p_seq`, `p_dispositivo`) y error
// de transporte que nunca lanza. No empujan aviso: no cambian golpes, y el juego se recalcula al leerlo.

export interface MarcarPuntitoInput {
  codigo: string
  jugadorId: string
  hoyo: number
  puntitoId: string
  /** true = marcar; false = quitar. Un greenie reemplaza a los demás del hoyo y quitarlo los borra todos (RPC). */
  marcar: boolean
  /** De `nuevaSecuencia()`. */
  seq?: number
}

/** `aplicada: false` = este dispositivo ya había guardado una marca más nueva sobre lo mismo (no cambió nada). */
export async function marcarPuntitoTimba(
  supabase: RondaLibreWriteClient,
  input: MarcarPuntitoInput,
): Promise<{ error: PostgrestError | null }> {
  const { error } = await rpcConPlazo(() => supabase.rpc('marcar_puntito_ronda_libre', {
    p_codigo: input.codigo,
    p_jugador_id: input.jugadorId,
    p_hoyo: input.hoyo,
    p_puntito_id: input.puntitoId,
    p_marcar: input.marcar,
    p_seq: input.seq ?? nuevaSecuencia(),
    p_dispositivo: DISPOSITIVO,
  }))
  return { error: error ?? null }
}

/** Retiro de un jugador desde un hoyo (inclusive, en orden de juego); `desdeHoyo: null` lo deshace. */
export async function marcarRetiroTimba(
  supabase: RondaLibreWriteClient,
  input: { codigo: string; jugadorId: string; desdeHoyo: number | null; seq?: number },
): Promise<{ error: PostgrestError | null }> {
  const { error } = await rpcConPlazo(() => supabase.rpc('marcar_retiro_ronda_libre', {
    p_codigo: input.codigo,
    p_jugador_id: input.jugadorId,
    p_desde_hoyo: input.desdeHoyo,
    p_seq: input.seq ?? nuevaSecuencia(),
    p_dispositivo: DISPOSITIVO,
  }))
  return { error: error ?? null }
}

/**
 * Drive del scramble (`@/golf/formats/drives-scramble`): quién tiró el drive del equipo en un hoyo (`jugador` =
 * índice en `drive_jugadores`), o `jugador: null` para desmarcarlo. Último valor gana; sin `seq`: el envío de un
 * equipo va en serie (`drives-pendientes.ts`). `drives` = los drives del equipo como quedaron en el servidor.
 * `turno`: el del anotador de la tarjeta de torneo; un drive de un anotador desactivado no se captura (P0003
 * `TARJETA_DE_OTRO_ANOTADOR_DETAIL`, definitivo en la cola de drives).
 */
export async function marcarDriveEquipo(
  supabase: RondaLibreWriteClient,
  input: { codigo: string; equipoId: string; hoyo: number; jugador: number | null; turno?: number | null },
): Promise<{ drives: unknown; error: PostgrestError | null }> {
  const { data, error } = await rpcConPlazo(() => supabase.rpc('marcar_drive_equipo', conTurno({
    p_equipo_id: input.equipoId,
    p_codigo: input.codigo,
    p_hoyo: input.hoyo,
    p_jugador: input.jugador,
  }, input.turno)))
  return { drives: error ? null : data ?? null, error: error ?? null }
}
