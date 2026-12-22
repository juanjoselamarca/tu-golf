// src/lib/data/tournaments/llave.ts
//
// La llave de match play en la base (`tournament_bracket_matches`, migraciones 20261220120000 y 20261220130000):
// leerla y armarla (o re-armarla) antes de iniciar. Plan: docs/superpowers/plans/2026-12-19-llaves-match-play.md §5.
//
//  - Leer: TODAS las filas del torneo, sin paginar (el UNIQUE (torneo, ronda, posición) y el CHECK de posición topan
//    la tabla en 63 filas por torneo, bajo el máximo de PostgREST), reconstruidas con `llaveDesdeFilas`.
//  - Armar: siembra por índice (`sembrarPorIndice`) o un orden manual validado (D2, `motivoDelOrdenManual`), el
//    cuadro con `armarLlave`, validado con `llaveDesdeFilas` ANTES de escribir, y la RPC `armar_llave` reemplaza
//    cruces y grupos de ronda 1 en una transacción (su primera sentencia es `bloquear_llave`). Reintenta un deadlock.
//
// Las escrituras son solo de service_role: quien llama ya validó sesión y permiso (`torneoDelOrganizador`).

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { esColumnaAusente, esTablaAusente, type ErrorPg } from '@/lib/data/pg-errors'
export { esJugadorEnLaLlave, MENSAJE_GRUPOS_DE_LA_LLAVE, MENSAJE_JUGADOR_EN_LA_LLAVE } from './llave-errores'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { inscritoAprobado, torneoSinEmpezar } from '@/golf/tournament-status'
import { datoDeHandicapDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import {
  armarLlave, filasDeLaLlave, llaveDesdeFilas, motivoDelOrdenManual, motivoLlave, sembrarPorIndice,
  type CruceConGrupo, type Llave,
} from '@/golf/torneo/llave'
import { nombreDelInscrito } from './motivo-para-no-iniciar'
import { START_PLAYER_SELECT, type StartPlayer } from './startTournament'

// ─── Lectura ─────────────────────────────────────────────────────────────────────────────────────────────────

export const CRUCES_DE_LA_LLAVE_SELECT =
  'id, ronda, posicion, player_a_id, player_b_id, siembra_a, siembra_b, ganador_player_id, decision, resultado, group_id'

interface FilaLeida {
  id: string
  ronda: number
  posicion: number
  player_a_id: string | null
  player_b_id: string | null
  siembra_a: number | null
  siembra_b: number | null
  ganador_player_id: string | null
  decision: string | null
  resultado?: string | null
  group_id: string | null
}

/**
 * Los cruces de la llave de un torneo, todos, ordenados por ronda y posición. Vacío = sin llave armada (o la base
 * todavía sin la tabla). Lanza si la lectura falla: quien llama no inventa una llave vacía.
 */
/**
 * Un cruce como está guardado: con su id (el de las RPC `avanzar_llave`, `crear_grupo_del_cruce`…) y el texto del
 * resultado que se guardó al decidirlo (`resultado`: «4&3» en un 'jugado'; null en el resto y sin decidir).
 */
export type CruceGuardado = CruceConGrupo & { id: string; resultado: string | null }

export async function leerCrucesDeLaLlave(svc: SupabaseClient, torneoId: string): Promise<CruceGuardado[]> {
  const { data, error } = await svc
    .from('tournament_bracket_matches')
    .select(CRUCES_DE_LA_LLAVE_SELECT)
    .eq('tournament_id', torneoId)
    .order('ronda', { ascending: true })
    .order('posicion', { ascending: true })
  if (error) {
    if (esTablaAusente(error)) return []
    throw new Error(error.message)
  }
  return ((data ?? []) as unknown as FilaLeida[]).map((f) => ({
    id: f.id,
    ronda: Number(f.ronda),
    posicion: Number(f.posicion),
    a: f.player_a_id,
    b: f.player_b_id,
    siembraA: f.siembra_a == null ? null : Number(f.siembra_a),
    siembraB: f.siembra_b == null ? null : Number(f.siembra_b),
    ganador: f.ganador_player_id,
    decision: f.decision,
    resultado: f.resultado ?? null,
    groupId: f.group_id,
  }))
}

/** La llave del torneo; null = sin armar. Lanza si la base está inconsistente (`llaveDesdeFilas`) o la lectura falla. */
export async function leerLlave(svc: SupabaseClient, torneoId: string): Promise<Llave | null> {
  const cruces = await leerCrucesDeLaLlave(svc, torneoId)
  return cruces.length === 0 ? null : llaveDesdeFilas(cruces)
}

/**
 * `tournaments.bracket_mode` del torneo; null si no tiene o si la base todavía no tiene la columna (migración
 * 20261220120000 sin aplicar: ningún torneo puede tener llave). Lanza si la lectura falla.
 */
export async function leerModoDeLlave(svc: SupabaseClient, torneoId: string): Promise<string | null> {
  const { data, error } = await svc.from('tournaments').select('bracket_mode').eq('id', torneoId).maybeSingle()
  if (error) {
    if (esColumnaAusente(error, 'bracket_mode')) return null
    throw new Error(error.message)
  }
  return ((data as { bracket_mode?: string | null } | null)?.bracket_mode) ?? null
}

// ─── Armado (puro) ───────────────────────────────────────────────────────────────────────────────────────────

/** Un aprobado como lo siembra la llave: `indice` = el de su inscripción (D3, `datoDeHandicapDelInscrito`). */
export interface AprobadoParaLaLlave {
  id: string
  nombre: string
  indice: number | null
}

/** Una fila como la recibe la RPC `armar_llave` (nombres de la tabla). */
export interface FilaParaArmar {
  ronda: number
  posicion: number
  player_a_id: string | null
  player_b_id: string | null
  siembra_a: number | null
  siembra_b: number | null
  ganador_player_id: string | null
  decision: string | null
}

/** El grupo (la tarjeta) de un match de ronda 1. */
export interface GrupoParaArmar {
  posicion: number
  nombre: string
  sort_order: number
}

export interface PlanDeArmado {
  llave: Llave
  filas: FilaParaArmar[]
  grupos: GrupoParaArmar[]
}

/**
 * Lo que escribe el armado: el cuadro de los `aprobados` sembrados por índice, o con el `orden` manual (sus ids, el
 * primero es la siembra 1). Un grupo «Match N» por cada match de ronda 1 (dos jugadores, sin bye), en el orden del
 * cuadro. `motivo` si no se puede (cantidad fuera de 2..64 u orden inválido). Valida las filas con `llaveDesdeFilas`
 * antes de devolverlas: el esquema solo ve cada fila con los topes del cuadro de 64.
 */
export function planDeArmado(aprobados: readonly AprobadoParaLaLlave[], orden?: readonly string[]): PlanDeArmado | { motivo: string } {
  const motivo = motivoLlave(aprobados.length)
    ?? (orden ? motivoDelOrdenManual(aprobados.map((p) => p.id), orden) : null)
  if (motivo) return { motivo }
  const sembrados = orden ? [...orden] : sembrarPorIndice(aprobados).map((p) => p.id)
  const llave = armarLlave(sembrados)
  const filasDelCuadro = filasDeLaLlave(llave)
  llaveDesdeFilas(filasDelCuadro)

  const grupos: GrupoParaArmar[] = filasDelCuadro
    .filter((f) => f.ronda === 1 && f.a != null && f.b != null && f.decision == null)
    .map((f, i) => ({ posicion: f.posicion, nombre: `Match ${i + 1}`, sort_order: i }))
  const filas: FilaParaArmar[] = filasDelCuadro.map((f) => ({
    ronda: f.ronda,
    posicion: f.posicion,
    player_a_id: f.a,
    player_b_id: f.b,
    siembra_a: f.siembraA,
    siembra_b: f.siembraB,
    ganador_player_id: f.ganador,
    decision: f.decision,
  }))
  return { llave, filas, grupos }
}

// ─── Armado (escritura) ──────────────────────────────────────────────────────────────────────────────────────

export const MENSAJE_LLAVE_TORNEO_EMPEZADO = 'El torneo ya empezó: la llave ya no se puede armar de nuevo.'
export const MENSAJE_TORNEO_SIN_LLAVE = 'Este torneo no se juega con llave.'
export const MENSAJE_LLAVE_CAMBIARON_LOS_INSCRITOS = 'Los inscritos cambiaron mientras se armaba la llave. Vuelve a intentarlo.'
export const MENSAJE_LLAVE_NO_DISPONIBLE = 'La llave todavía no está disponible. Intenta más tarde.'
export const MENSAJE_LLAVE_ERROR = 'No se pudo armar la llave. Intenta de nuevo.'

/** Un jugador de la llave ya está en un grupo que no es de ella: se saca de ahí antes de armar. */
export function mensajeJugadorEnOtroGrupo(nombre: string): string {
  return `${nombre} ya está en otro grupo. Sácalo de ese grupo y vuelve a armar la llave.`
}

export type ResultadoDeArmar =
  | { ok: true; llave: Llave }
  | { ok: false; status: 400 | 409 | 500 | 503; error: string }

/** Reintentos ante un deadlock (40P01) con otra escritura de la llave o de los grupos. */
export const REINTENTOS_ARMAR_LLAVE = 3

/** El torneo como lo necesita el armado (lo trae `torneoDelOrganizador`). */
export interface TorneoParaArmar {
  id: string
  status: string | null
  hcp_calc_mode?: string | null
}

/**
 * Arma (o re-arma) la llave del torneo antes de iniciar, con los aprobados de ahora. `orden`: los ids en el orden
 * manual (D2); sin él, por índice. 409 si el torneo ya empezó o no es de llave; 400 si la cantidad o el orden no
 * sirven. La RPC repite bajo candado lo que solo ahí se ve (torneo sin empezar, aprobados, un jugador = un grupo).
 */
export async function armarLaLlave(svc: SupabaseClient, torneo: TorneoParaArmar, orden?: readonly string[]): Promise<ResultadoDeArmar> {
  const meta = { tournamentId: torneo.id }
  try {
    if (!torneoSinEmpezar(torneo.status)) return { ok: false, status: 409, error: MENSAJE_LLAVE_TORNEO_EMPEZADO }
    if (!juegaConLlave(await leerModoDeLlave(svc, torneo.id))) return { ok: false, status: 409, error: MENSAJE_TORNEO_SIN_LLAVE }

    const { data, error } = await svc.from('players').select(START_PLAYER_SELECT).eq('tournament_id', torneo.id)
    if (error) throw new Error(error.message)
    const aprobados = ((data ?? []) as unknown as StartPlayer[])
      .filter((p) => inscritoAprobado(p.status))
      .map((p) => ({ id: p.id, nombre: nombreDelInscrito(p), indice: datoDeHandicapDelInscrito(p, torneo.hcp_calc_mode) }))

    const plan = planDeArmado(aprobados, orden)
    if ('motivo' in plan) return { ok: false, status: 400, error: plan.motivo }

    for (let intento = 1; intento <= REINTENTOS_ARMAR_LLAVE; intento++) {
      const { error: rpcError } = await svc.rpc('armar_llave', { p_torneo: torneo.id, p_filas: plan.filas, p_grupos: plan.grupos })
      if (!rpcError) return { ok: true, llave: plan.llave }
      if (rpcError.code === '40P01' && intento < REINTENTOS_ARMAR_LLAVE) continue
      return errorDeArmar(rpcError, aprobados, meta)
    }
    return { ok: false, status: 500, error: MENSAJE_LLAVE_ERROR }
  } catch (err) {
    void captureError(err, { context: 'llave.armar', level: 'error', meta })
    return { ok: false, status: 500, error: MENSAJE_LLAVE_ERROR }
  }
}

/** El error de la RPC en palabras del organizador (códigos de 20261220130000). */
function errorDeArmar(error: NonNullable<ErrorPg>, aprobados: readonly AprobadoParaLaLlave[], meta: Record<string, unknown>): ResultadoDeArmar {
  if (error.code === 'P0003') {
    return { ok: false, status: 409, error: /no se juega con llave/.test(error.message ?? '') ? MENSAJE_TORNEO_SIN_LLAVE : MENSAJE_LLAVE_TORNEO_EMPEZADO }
  }
  if (error.code === '23505') {
    // Solo el RAISE de la RPC nombra a un aprobado. Otro 23505 (un UNIQUE de la tabla) es una falla, no un aviso.
    const id = /jugador (\S+) ya está en otro grupo/.exec(error.message ?? '')?.[1]
    const jugador = aprobados.find((p) => p.id === id)
    if (jugador) return { ok: false, status: 409, error: mensajeJugadorEnOtroGrupo(jugador.nombre) }
    void captureError(error, { context: 'llave.armar.23505', level: 'error', meta })
    return { ok: false, status: 500, error: MENSAJE_LLAVE_ERROR }
  }
  // 22023 con un plan ya validado: lo que cambió fue la base (alguien dejó de estar aprobado entre la lectura y el armado).
  if (error.code === '22023') return { ok: false, status: 409, error: MENSAJE_LLAVE_CAMBIARON_LOS_INSCRITOS }
  if (error.code === 'PGRST202' || error.code === '42883') {
    void captureError(error, { context: 'llave.armar.rpc-ausente', level: 'warning', meta })
    return { ok: false, status: 503, error: MENSAJE_LLAVE_NO_DISPONIBLE }
  }
  void captureError(error, { context: 'llave.armar.rpc', level: 'error', meta })
  return { ok: false, status: 500, error: MENSAJE_LLAVE_ERROR }
}

// ─── Inscrito en la llave ────────────────────────────────────────────────────────────────────────────────────

/** ¿El torneo tiene llave armada (algún cruce)? false si la base todavía no tiene la tabla. Lanza si la lectura falla. */
export async function tieneLlaveArmada(svc: SupabaseClient, torneoId: string): Promise<boolean> {
  const { data, error } = await svc.from('tournament_bracket_matches').select('id').eq('tournament_id', torneoId).limit(1)
  if (error) {
    if (esTablaAusente(error)) return false
    throw new Error(error.message)
  }
  return (data ?? []).length > 0
}
