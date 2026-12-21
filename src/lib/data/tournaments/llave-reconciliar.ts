// src/lib/data/tournaments/llave-reconciliar.ts
//
// Avanzar la llave de match play con el torneo en juego (plan docs/superpowers/plans/2026-12-19-llaves-match-play.md §5,
// «Avanzar»). `reconciliarLaLlave` recalcula TODO desde la base, sin nada del cliente, y es idempotente: correrla dos
// veces (o dos a la vez) deja lo mismo. Lo llaman el organizador (POST …/llave/reconciliar), el servidor después de que
// se cierran tarjetas de cruces (`avanzarLlaveTrasCerrarTarjetas`: el aviso de /api/push/round-update, el cierre del
// torneo, el cierre forzado y el cambio de estado del admin) y, más adelante, el
// panel y la vista: nada depende de un teléfono.
//
//  1. Cada cruce por jugarse con grupo y su tarjeta CERRADA: el ganador lo dice el motor (`buildMatchResult` →
//     `ganadorDelMatchJugado`, la cadena de la copa). Con ganador, `avanzar_llave` (decisión 'jugado', el texto del
//     resultado: «4&3», «1 UP»). AS al último hoyo o cerrada sin terminar: queda para el comité (D1), nunca aquí.
//     Con `auditar`, también relee los cruces ya avanzados de esas tarjetas ('jugado' o 'desempate') y deshace lo que
//     la tarjeta ya no respalda.
//     A una tarjeta cerrada a medio enlazar se le completa el enlace (`completar_enlace_del_cruce`), nunca se borra. Una
//     jugada sin la tabla de SI del match (`tablaDeSiDelMatchAlDia`) no avanza sola: el comité.
// 1b. Cada cruce listo con UN jugador retirado (WD/DQ): `adjudicar_por_retiro` (walkover si su tarjeta no tiene
//     juego, retiro si lo tiene). Los dos retirados: el comité. El retiro adjudica en el acto, también desde /api/game.
//  2. Cada cruce listo para jugarse sin grupo: `crear_grupo_del_cruce` (bajo `bloquear_llave`, idempotente).
//  3. Cada grupo de un cruce listo sin tarjeta: `materializarGrupoDelTorneo` (la misma tarjeta del inicio: tee por
//     jugador, `hcp_pct`, hándicap de la inscripción, D3) y la tabla de SI del match (LB-22). Si la SI falla, la
//     tarjeta se suelta por `soltar_tarjeta_del_cruce` (solo sin juego) y la próxima pasada la arma.
// Todo UPDATE de cruces va por RPC (las que toman `bloquear_llave`); un deadlock (40P01) se reintenta.
// Duración: corre en `after()` de rutas sin `maxDuration` propio (Fluid Compute: 300 s). Un cuadro de 64 en el peor
// caso (32 tarjetas cerradas a la vez por el cierre del torneo, o 16 grupos y tarjetas por armar) son unas pocas
// centenas de consultas cortas: decenas de segundos como mucho. Si se corta, la próxima pasada sigue (idempotente).

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { esColumnaAusente, esTablaAusente, type ErrorPg } from '@/lib/data/pg-errors'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { inscritoAprobado } from '@/golf/tournament-status'
import { FINALIZADO_STATUSES, fechaHoyChile, torneoAceptaScores } from '@/golf/tournament-live-status'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { parDelMatch } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'
import { isMatchPlayFormat, resolveFormatoJuego } from '@/golf/formats'
import {
  cruceListoParaJugar, decisionAtadaALaTarjeta, ganadorDelMatchJugado, llaveDesdeFilas, nombreDelGrupoDelCruce,
  ordenDelGrupoDelCruce, type ResultadoDelMatchJugado,
} from '@/golf/torneo/llave'
import { buildMatchResult } from '@/lib/ronda/match'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { leerCrucesDeLaLlave, MENSAJE_TORNEO_SIN_LLAVE, type CruceGuardado } from './llave'
import { leerTorneoParaMaterializar } from './leer-para-iniciar'
import { leerContextoDeMaterializar, materializarGrupoDelTorneo, type ContextoDeMaterializar } from './materializar-grupo'
import { fetchStartGroups, gruposSinTarjeta, START_PLAYER_SELECT, type StartGroup, type StartPlayer } from './startTournament'
import { grupoEnlazadoIncompleto } from './motivo-para-no-iniciar'
import { fijarTablasDeSiDeLosMatches, tablaDeSiDelMatchAlDia } from './tabla-si-del-match'

export const MENSAJE_RECONCILIAR_ERROR = 'No se pudo poner al día la llave. Intenta de nuevo.'

/** Reintentos de una RPC de la llave ante un deadlock (40P01) con otra escritura de la llave o de los grupos. */
export const REINTENTOS_RPC_LLAVE = 3

/** Llama a una RPC de la llave y la reintenta si choca en deadlock (40P01). */
export async function rpcDeLaLlave<T, E extends ErrorPg = ErrorPg>(
  llamar: () => PromiseLike<{ data: T | null; error: E }>,
): Promise<{ data: T | null; error: E }> {
  let res = await llamar()
  for (let intento = 2; intento <= REINTENTOS_RPC_LLAVE && res.error?.code === '40P01'; intento++) res = await llamar()
  return res
}

export type ResultadoDeReconciliar =
  | {
      ok: true
      /** Cruces que avanzó con el ganador de su tarjeta. */
      avanzados: number
      gruposCreados: number
      tarjetasCreadas: number
      /** Cruces que esperan al comité: AS al último hoyo, tarjeta cerrada sin terminar, o un jugador que ya no está aprobado. */
      paraElComite: number
    }
  | { ok: false; status: 404 | 409 | 500; error: string }

export interface TarjetaDelGrupo {
  rondaId: string
  codigo: string
  estado: string | null
  /** jugador_ronda_id → player_id (el enlace del inicio). */
  playerDeFila: Map<string, string>
}

/** La tarjeta de cada grupo pedido (los sin tarjeta no aparecen). Lanza si una lectura falla. */
export async function leerTarjetasDeLosGrupos(svc: SupabaseClient, groupIds: readonly string[]): Promise<Map<string, TarjetaDelGrupo>> {
  const { data: grupos, error } = await svc
    .from('tournament_groups')
    .select('id, ronda_libre_id, tournament_group_players(player_id, jugador_ronda_id)')
    .in('id', [...groupIds])
  if (error) throw new Error(error.message)
  const filas = (grupos ?? []) as unknown as Array<{
    id: string; ronda_libre_id: string | null; tournament_group_players: Array<{ player_id: string; jugador_ronda_id: string | null }> | null
  }>
  const rondaIds = filas.map((g) => g.ronda_libre_id).filter((id): id is string => !!id)
  if (rondaIds.length === 0) return new Map()
  const { data: rondas, error: rErr } = await svc.from('rondas_libres').select('id, codigo, estado').in('id', rondaIds)
  if (rErr) throw new Error(rErr.message)
  const rondaPorId = new Map(((rondas ?? []) as Array<{ id: string; codigo: string; estado: string | null }>).map((r) => [r.id, r]))
  const tarjetas = new Map<string, TarjetaDelGrupo>()
  for (const g of filas) {
    const r = g.ronda_libre_id ? rondaPorId.get(g.ronda_libre_id) : undefined
    if (!r) continue
    const playerDeFila = new Map((g.tournament_group_players ?? []).flatMap((p) => (p.jugador_ronda_id ? [[p.jugador_ronda_id, p.player_id] as const] : [])))
    tarjetas.set(g.id, { rondaId: r.id, codigo: r.codigo, estado: r.estado, playerDeFila })
  }
  return tarjetas
}

/**
 * Los jugadores del match EN EL ORDEN DE LA TARJETA (`a` = primera fila del `MatchResult`, que no tiene por qué ser
 * el lado A del cruce). Lanza si la tarjeta no es un par enlazado a los dos jugadores del cruce: una llave no avanza
 * con una tarjeta que no calza.
 */
export function jugadoresEnOrdenDeLaTarjeta(
  filas: ReadonlyArray<{ id: string }>,
  playerDeFila: ReadonlyMap<string, string>,
  cruce: Pick<CruceGuardado, 'a' | 'b'>,
): { a: string; b: string } {
  const par = parDelMatch(filas)
  const a = par ? playerDeFila.get(par[0].id) : undefined
  const b = par ? playerDeFila.get(par[1].id) : undefined
  if (!a || !b || a === b || ![a, b].includes(cruce.a ?? '') || ![a, b].includes(cruce.b ?? '')) {
    throw new Error('la tarjeta del cruce no calza con sus dos jugadores')
  }
  return { a, b }
}

/** Resultado del match de un cruce leído de su tarjeta, con el texto del motor («4&3»). Lanza si no se pudo leer. */
export async function resultadoDeLaTarjeta(
  svc: SupabaseClient,
  cruce: CruceGuardado,
  tarjeta: TarjetaDelGrupo,
): Promise<{ resultado: ResultadoDelMatchJugado; texto: string | null }> {
  const res = await cargarRondaLibreEnVivo(svc, tarjeta.codigo, leerIndicesDelCliente(svc))
  if (res.status !== 'ok') throw new Error(`la tarjeta ${tarjeta.codigo} respondió ${res.status}`)
  const { ronda, parMap, siMap, courseHcpMap } = res
  const match = buildMatchResult(ronda, parMap, siMap, courseHcpMap)
  const jugadores = jugadoresEnOrdenDeLaTarjeta(ronda.ronda_libre_jugadores, tarjeta.playerDeFila, cruce)
  return { resultado: ganadorDelMatchJugado(match, esRondaCerrada(ronda.estado), jugadores), texto: match?.display ?? null }
}

/**
 * Un grupo con la tarjeta enlazada pero con un jugador sin su fila (`grupoEnlazadoIncompleto`) es, durante unos
 * segundos, otra reconciliación armándolo (enlaza el grupo y después a cada jugador). Pasado este plazo es un armado que
 * quedó a medias (se cortó la función): se deshace y se vuelve a armar, SOLO si nadie pudo jugar con esa tarjeta
 * (`deshacer_tarjeta_del_cruce`). La edad sola no basta: desde el enlace del grupo la tarjeta ya se puede anotar.
 */
export const ENLACE_INCOMPLETO_VENCIDO_MS = 2 * 60 * 1000

/**
 * Pone al día la llave del torneo (ver la cabecera). Sin llave: 409. Sin empezar: nada. Con el torneo cerrado solo
 * avanza (paso 1): el cierre finaliza las tarjetas y un match terminado avanza igual; no se crean grupos ni tarjetas.
 * Lo que no pudo hacer queda en Sentry y la respuesta es 500: reintentar es seguro.
 * `auditar`: tarjetas recién cerradas de cruces que YA tienen ganador 'jugado' o 'desempate' (la reabrieron por fuera
 * de «Reabrir tarjeta», p. ej. el admin, y la corrigieron). Si el motor da otro resultado (un desempate: si ya no da
 * AS), la decisión se deshace y se rehace; si el cruce siguiente ya se jugó, no se reescribe nada: aviso al comité.
 */
export async function reconciliarLaLlave(
  svc: SupabaseClient,
  torneoId: string,
  opciones: { auditar?: ReadonlySet<string> } = {},
): Promise<ResultadoDeReconciliar> {
  const meta = { tournamentId: torneoId }
  const r = { avanzados: 0, gruposCreados: 0, tarjetasCreadas: 0, paraElComite: 0 }
  let fallas = 0
  const fallo = (context: string, err: unknown, extra: Record<string, unknown> = {}) => {
    fallas++
    void captureError(err, { context: `llave.reconciliar.${context}`, level: 'error', meta: { ...meta, ...extra } })
  }
  const alComite = (context: string, mensaje: string, extra: Record<string, unknown>) => {
    r.paraElComite++
    void captureError(new Error(mensaje), { context: `llave.reconciliar.${context}`, level: 'warning', meta: { ...meta, ...extra } })
  }
  try {
    const torneo = await leerTorneoParaMaterializar(svc, torneoId)
    if (!torneo) return { ok: false, status: 404, error: 'Torneo no encontrado' }
    if (!juegaConLlave(torneo.bracket_mode)) return { ok: false, status: 409, error: MENSAJE_TORNEO_SIN_LLAVE }
    const enJuego = torneoAceptaScores(torneo.status)
    if (!enJuego && !FINALIZADO_STATUSES.has(torneo.status ?? '')) return { ok: true, ...r }

    // 1. Avanzar los cruces cuya tarjeta cerró con ganador (y auditar los ya avanzados cuya tarjeta se volvió a cerrar).
    let cruces = await leerCrucesDeLaLlave(svc, torneoId)
    if (cruces.length === 0) return { ok: true, ...r }
    const llave = llaveDesdeFilas(cruces)
    const auditar = opciones.auditar ?? new Set<string>()
    const conTarjeta = cruces.filter((c) => c.groupId && (cruceListoParaJugar(c) || (decisionAtadaALaTarjeta(c.decision) && auditar.size > 0)))
    const tarjetas = conTarjeta.length > 0 ? await leerTarjetasDeLosGrupos(svc, conTarjeta.map((c) => c.groupId as string)) : new Map<string, TarjetaDelGrupo>()
    for (const c of conTarjeta) {
      const tarjeta = tarjetas.get(c.groupId as string)
      if (!tarjeta || !esRondaCerrada(tarjeta.estado)) continue
      if (c.ganador && !auditar.has(tarjeta.rondaId)) continue
      const donde = { ronda: c.ronda, posicion: c.posicion }
      try {
        // Un jugador sin su fila (armado cortado y después jugado: no se pudo soltar): se completa el enlace, nunca se
        // borra; si no se puede sin ambigüedad, el comité.
        const deLaTarjeta = tarjeta.playerDeFila.size === 2 ? tarjeta : await completarElEnlace(svc, c.groupId as string, tarjeta, fallo, alComite, donde)
        if (!deLaTarjeta) continue
        const { resultado, texto } = await resultadoDeLaTarjeta(svc, c, deLaTarjeta)
        // Lo que la tarjeta sigue respaldando no se toca: un 'jugado' con el mismo ganador, o un desempate (D1) mientras
        // la tarjeta siga dando AS. Si no, se deshace y se rehace con lo que da ahora (o lo ve el comité).
        if (c.decision === 'desempate' ? resultado?.estado === 'empate' : c.ganador && resultado?.estado === 'ganado' && resultado.ganador === c.ganador) continue
        // Una tarjeta jugada sin la tabla de SI del match (el armado se cortó antes de fijarla, o no se pudo fijar y ya
        // tenía golpes) no se re-fija: cambiarle la SI reescribe el resultado. El ganador no es seguro: el comité.
        if (resultado?.estado === 'ganado' && !(await tablaDeSiDelMatchAlDia(svc, deLaTarjeta.rondaId))) {
          alComite('tabla-si-de-la-ronda', 'la tarjeta del cruce se jugó sin la tabla de SI del match', donde)
          continue
        }
        if (c.ganador && !(await deshacerDecision(svc, c, fallo, alComite))) continue
        if (resultado?.estado !== 'ganado') {
          if (resultado) r.paraElComite++
          continue
        }
        const { error } = await rpcDeLaLlave(() => svc.rpc('avanzar_llave', {
          p_match_id: c.id, p_ganador: resultado.ganador, p_decision: 'jugado', p_resultado: texto, p_por: null,
        }))
        if (error) fallo('avanzar', error, donde)
        else r.avanzados++
      } catch (err) {
        fallo('leer-tarjeta', err, donde)
      }
    }

    // 1b. El retiro adjudica: el rival de un retirado (WD/DQ) pasa (`adjudicar_por_retiro`: walkover o retiro). Cada
    // adjudicación puede llevar al rival a otro cruce con un retirado: se repite hasta que no cambie nada (una vuelta
    // por ronda como mucho). Los dos retirados: el comité (dos adjudicaciones).
    const inscritos = await leerInscritos(svc, torneoId)
    const aprobado = new Set(inscritos.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
    const desiertos = new Set<string>()
    for (let vuelta = 0, cambio = r.avanzados > 0; vuelta <= llave.rondas; vuelta++) {
      if (cambio) cruces = await leerCrucesDeLaLlave(svc, torneoId)
      cambio = false
      for (const c of cruces.filter((x) => cruceListoParaJugar(x))) {
        const retirados = [c.a, c.b].filter((id): id is string => !!id && !aprobado.has(id))
        if (retirados.length === 0) continue
        if (retirados.length === 2) {
          desiertos.add(c.id)
          continue
        }
        const { data, error } = await rpcDeLaLlave(() => svc.rpc('adjudicar_por_retiro', { p_match_id: c.id, p_retirado: retirados[0] }))
        if (error) fallo('adjudicar-retiro', error, { ronda: c.ronda, posicion: c.posicion })
        else if ((data as { adjudicado?: boolean } | null)?.adjudicado) {
          r.avanzados++
          cambio = true
        }
      }
      if (!cambio) break
    }
    r.paraElComite += desiertos.size
    // Cerrado, la llave no sigue armándose: lo que falte lo decide el comité.
    if (!enJuego) return cerrar()

    // 2. Un grupo por cada cruce listo para jugarse (con sus dos jugadores compitiendo) que todavía no lo tiene.
    if (r.avanzados > 0) cruces = await leerCrucesDeLaLlave(svc, torneoId)
    const listos = cruces.filter((c) => cruceListoParaJugar(c) && aprobado.has(c.a as string) && aprobado.has(c.b as string))
    for (const c of listos.filter((x) => !x.groupId)) {
      const { data, error } = await rpcDeLaLlave(() => svc.rpc('crear_grupo_del_cruce', {
        p_match_id: c.id, p_nombre: nombreDelGrupoDelCruce(c, llave.rondas), p_sort_order: ordenDelGrupoDelCruce(c, llave.tamano),
      }))
      const creado = data as { group_id?: string; creado?: boolean } | null
      if (error || !creado?.group_id) {
        fallo('crear-grupo', error ?? new Error('crear_grupo_del_cruce sin group_id'), { ronda: c.ronda, posicion: c.posicion })
        continue
      }
      c.groupId = creado.group_id
      if (creado.creado) r.gruposCreados++
    }

    // 3. La tarjeta de cada grupo de un cruce listo que no la tiene completa (`gruposSinTarjeta`, la del inicio).
    const conGrupo = new Set(listos.map((c) => c.groupId).filter((id): id is string => !!id))
    if (conGrupo.size === 0) return cerrar()
    const { groups, error: gErr } = await fetchStartGroups(svc, torneoId)
    if (gErr) throw gErr
    const pendientes = gruposSinTarjeta(groups).filter((g) => conGrupo.has(g.id))
    if (pendientes.length === 0) return cerrar()
    const porArmar = await soltarEnlacesVencidos(svc, pendientes, fallo, () => { r.paraElComite++ })
    if (porArmar.length === 0) return cerrar()

    const aprobados = inscritos.filter((p) => aprobado.has(p.id))
    // El cruce de una ronda siguiente se juega otro día: su tarjeta lleva la fecha en que nace.
    const contexto: ContextoDeMaterializar = await leerContextoDeMaterializar(svc, torneo, fechaHoyChile(new Date()))
    const deMatch = isMatchPlayFormat(resolveFormatoJuego(torneo))
    for (const grupo of porArmar) {
      // Un retirado (WD) no juega: ese cruce lo resuelve el comité (walkover o retiro), no una tarjeta.
      if (grupo.players.length !== 2 || !grupo.players.every((gp) => aprobado.has(gp.player_id))) {
        r.paraElComite++
        continue
      }
      const res = await materializarGrupoDelTorneo(svc, { torneo, grupo, inscritos: aprobados, contexto })
      // Otra reconciliación lo armó primero: lo suyo vale y esta copia ya se borró.
      if (!res.ok && res.conflicto) continue
      if (!res.ok) {
        fallo('tarjeta', new Error(res.error), { grupo: grupo.name })
        continue
      }
      // Match play neto: la tabla de SI del match es la carta del que recibe golpes (LB-22), como en el inicio. Se fija
      // después de enlazar porque `fijarTablaDeSiDelMatch` lee el tee de cada jugador por el enlace del grupo. Ventana:
      // entre el enlace y esta escritura (milisegundos) quien abra la tarjeta la ve con la SI de la ronda; si no se
      // fija, la tarjeta se suelta (`soltar_tarjeta_del_cruce`: solo si nadie jugó con ella, bajo candado) y la próxima
      // pasada la arma de nuevo; si alguien ya anotó, se queda con la SI de la ronda y lo ve el comité.
      if (deMatch && !(await fijarTablasDeSiDeLosMatches(svc, [res.rondaId], contexto.teesDelTorneo))) {
        fallo('tabla-si', new Error('no se pudo fijar la tabla de SI del match'), { grupo: grupo.name })
        const { data: suelta, error: sErr } = await rpcDeLaLlave(() => svc.rpc('soltar_tarjeta_del_cruce', {
          p_group_id: res.groupId, p_ronda_id: res.rondaId, p_solo_incompleta: false,
        }))
        const { deshecho, motivo } = (suelta ?? {}) as { deshecho?: boolean; motivo?: string | null }
        if (sErr) fallo('tabla-si-soltar', sErr, { grupo: grupo.name })
        else if (!deshecho) alComite('tabla-si-no-soltable', `la tarjeta sin tabla de SI no se puede soltar: ${motivo ?? 'sin respuesta'}`, { grupo: grupo.name })
        continue
      }
      r.tarjetasCreadas++
    }
    return cerrar()
  } catch (err) {
    void captureError(err, { context: 'llave.reconciliar', level: 'error', meta })
    return { ok: false, status: 500, error: MENSAJE_RECONCILIAR_ERROR }
  }

  function cerrar(): ResultadoDeReconciliar {
    return fallas > 0 ? { ok: false, status: 500, error: MENSAJE_RECONCILIAR_ERROR } : { ok: true, ...r }
  }
}

/** Los inscritos del torneo, todos y con su estado (el retiro adjudica). Lanza si la lectura falla. */
async function leerInscritos(svc: SupabaseClient, torneoId: string): Promise<StartPlayer[]> {
  const { data, error } = await svc.from('players').select(START_PLAYER_SELECT).eq('tournament_id', torneoId)
  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as StartPlayer[]
}

/**
 * Completa el enlace de una tarjeta de cruce cerrada a la que le falta la fila de un jugador (`completar_enlace_del_cruce`,
 * bajo `bloquear_llave`: solo si la fila de cada uno no es ambigua). Devuelve la tarjeta releída con sus dos filas, o
 * null si no se pudo: «resuelto» (otra pasada la cambió; la próxima la ve como es), lo demás al comité y un error de
 * la RPC como falla de la pasada.
 */
async function completarElEnlace(
  svc: SupabaseClient,
  groupId: string,
  tarjeta: TarjetaDelGrupo,
  fallo: (context: string, err: unknown, extra?: Record<string, unknown>) => void,
  alComite: (context: string, mensaje: string, extra: Record<string, unknown>) => void,
  donde: Record<string, unknown>,
): Promise<TarjetaDelGrupo | null> {
  const { data, error } = await rpcDeLaLlave(() => svc.rpc('completar_enlace_del_cruce', { p_group_id: groupId, p_ronda_id: tarjeta.rondaId }))
  if (error) {
    fallo('completar-enlace', error, donde)
    return null
  }
  const { completado, motivo } = (data ?? {}) as { completado?: boolean; motivo?: string | null }
  if (!completado) {
    if (motivo !== 'resuelto') {
      alComite('tarjeta-cerrada-incompleta', `la tarjeta cerrada del cruce no tiene la fila de los dos jugadores y no se puede completar: ${motivo ?? 'sin respuesta'}`, { ...donde, motivo })
    }
    return null
  }
  const releida = (await leerTarjetasDeLosGrupos(svc, [groupId])).get(groupId)
  if (!releida || releida.rondaId !== tarjeta.rondaId || releida.playerDeFila.size !== 2) {
    fallo('completar-enlace', new Error('la tarjeta completada no se releyó con sus dos filas'), donde)
    return null
  }
  return releida
}

/**
 * Deshace la decisión de un cruce que su tarjeta ya no respalda (`deshacer_decision_del_cruce`: saca al ganador del
 * cruce siguiente y descarta el grupo y la tarjeta sin juego de ese cruce). Si el siguiente ya se jugó o está decidido
 * (P0003) o algo apunta a su tarjeta, no toca nada: la llave nunca se reescribe sola sobre un match jugado, lo ve el
 * comité. true = deshecha.
 */
async function deshacerDecision(
  svc: SupabaseClient,
  cruce: CruceGuardado,
  fallo: (context: string, err: unknown, extra?: Record<string, unknown>) => void,
  alComite: (context: string, mensaje: string, extra: Record<string, unknown>) => void,
): Promise<boolean> {
  const donde = { ronda: cruce.ronda, posicion: cruce.posicion, ganador: cruce.ganador }
  const { data, error } = await rpcDeLaLlave(() => svc.rpc('deshacer_decision_del_cruce', { p_match_id: cruce.id }))
  if (error?.code === 'P0003') {
    alComite('ganador-contradice-tarjeta', 'la tarjeta corregida da otro resultado y el cruce siguiente ya se jugó', donde)
    return false
  }
  if (error) {
    fallo('deshacer-decision', error, donde)
    return false
  }
  if ((data as { motivo?: string | null } | null)?.motivo === 'con-datos') {
    alComite('ganador-contradice-tarjeta', 'la tarjeta corregida da otro resultado y la del cruce siguiente tiene datos asociados', donde)
    return false
  }
  return true
}

/**
 * De los grupos sin tarjeta completa, los que se pueden armar ya: los sin tarjeta, y los de enlace incompleto vencido
 * (`ENLACE_INCOMPLETO_VENCIDO_MS`) que `deshacer_tarjeta_del_cruce` soltó. Esa RPC borra la tarjeta solo si sigue en
 * curso, sin un golpe y con el grupo de 2, comprobado bajo candado en la misma transacción del borrado; si no, la
 * tarjeta queda como está y el cruce va al comité (con un aviso en Sentry, sin 500). Uno incompleto reciente lo está armando otra pasada: se
 * deja. Lanza si no se pudo leer cuándo nació la tarjeta.
 */
async function soltarEnlacesVencidos(
  svc: SupabaseClient,
  pendientes: StartGroup[],
  fallo: (context: string, err: unknown, extra?: Record<string, unknown>) => void,
  paraElComite: () => void,
): Promise<StartGroup[]> {
  const incompletos = pendientes.filter(grupoEnlazadoIncompleto)
  if (incompletos.length === 0) return pendientes
  const { data, error } = await svc.from('rondas_libres').select('id, created_at').in('id', incompletos.map((g) => g.ronda_libre_id as string))
  if (error) throw new Error(error.message)
  const nacio = new Map(((data ?? []) as Array<{ id: string; created_at: string | null }>).map((x) => [x.id, x.created_at]))
  const listos = pendientes.filter((g) => !grupoEnlazadoIncompleto(g))
  for (const g of incompletos) {
    const rondaId = g.ronda_libre_id as string
    const creada = nacio.get(rondaId)
    if (creada && Date.now() - Date.parse(creada) < ENLACE_INCOMPLETO_VENCIDO_MS) continue
    const { data: res, error: dErr } = await rpcDeLaLlave(() => svc.rpc('deshacer_tarjeta_del_cruce', { p_group_id: g.id, p_ronda_id: rondaId }))
    if (dErr) {
      fallo('deshacer-incompleto', dErr, { grupo: g.name })
      continue
    }
    const { deshecho, motivo } = (res ?? {}) as { deshecho?: boolean; motivo?: string | null }
    // Otra pasada ya la resolvió (la completó o la soltó): nada que hacer aquí.
    if (!deshecho && motivo === 'resuelto') continue
    if (!deshecho) {
      // Con golpes, cerrada, con datos asociados o un grupo que no es de 2: nunca se borra sola, lo decide el comité.
      // No es una falla de la pasada (reintentar no lo cambia): 200 con el cruce contado para el comité, y un aviso.
      paraElComite()
      void captureError(new Error(`la tarjeta incompleta del cruce no se puede soltar: ${motivo ?? 'sin respuesta'}`), {
        context: 'llave.reconciliar.incompleto-no-soltable', level: 'warning', meta: { groupId: g.id, rondaId, grupo: g.name, motivo },
      })
      continue
    }
    listos.push({ ...g, ronda_libre_id: null, players: g.players.map((p) => ({ ...p, jugador_ronda_id: null })) })
  }
  return listos
}

/**
 * Base sin la llave (migración sin aplicar): sin la columna `bracket_mode` o sin la tabla de cruces. El PGRST200
 * (PostgREST no conoce la relación) también puede ser su caché de esquema desfasada con la tabla ya creada: se sale
 * igual, pero queda un aviso en Sentry para que no pase en silencio.
 */
export function esBaseSinLlave(error: ErrorPg, meta: Record<string, unknown>): boolean {
  if (esColumnaAusente(error, 'bracket_mode') || esTablaAusente(error)) return true
  if (error?.code !== 'PGRST200' || !(error.message ?? '').includes('tournament_bracket_matches')) return false
  void captureError(error, { context: 'llave.tras-cerrar-tarjeta.relacion-ausente', level: 'warning', meta })
  return true
}

/** Tamaño de cada `.in()` de ids: la URL de PostgREST tiene un largo máximo (un cierre puede traer cientos). */
export const LOTE_DE_IDS = 100

const unaFila = <T>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null))

/**
 * Después de cerrarse tarjetas (el anotador por /api/push/round-update, el cierre del torneo, el admin): si alguna es
 * de un cruce de una llave que todavía no tiene ganador, pone al día su llave (una vez por torneo). Si el cruce ya
 * avanzó como 'jugado' (la tarjeta se reabrió por fuera de «Reabrir tarjeta» y se volvió a cerrar), la reconciliación
 * la audita: la llave nunca queda con un ganador que contradice su tarjeta sin que nadie lo sepa. Sin tarjetas de
 * match play cerradas, ni una consulta; con ellas, una por cada `LOTE_DE_IDS` tarjetas (grupo → modo de llave del
 * torneo y ganador del cruce). Nunca lanza: el cierre ya está confirmado y lo que falle aquí lo recupera la reconciliación del panel.
 */
export async function avanzarLlaveTrasCerrarTarjetas(
  svc: SupabaseClient,
  tarjetas: ReadonlyArray<{ rondaId: string; formato: string | null; estado: string | null }>,
): Promise<void> {
  const rondaIds = tarjetas.filter((t) => esRondaCerrada(t.estado) && isMatchPlayFormat(t.formato)).map((t) => t.rondaId)
  if (rondaIds.length === 0) return
  try {
    const filas: unknown[] = []
    for (let i = 0; i < rondaIds.length; i += LOTE_DE_IDS) {
      const { data, error } = await svc
        .from('tournament_groups')
        .select('tournament_id, ronda_libre_id, tournaments(bracket_mode), tournament_bracket_matches(ganador_player_id, decision)')
        .in('ronda_libre_id', rondaIds.slice(i, i + LOTE_DE_IDS))
      if (error) {
        if (esBaseSinLlave(error, { rondas: rondaIds.length })) return
        throw new Error(error.message)
      }
      filas.push(...(data ?? []))
    }
    type CruceEmbebido = { ganador_player_id: string | null; decision?: string | null }
    const torneos = new Map<string, Set<string>>()
    for (const g of filas as Array<{
      tournament_id: string
      ronda_libre_id: string | null
      tournaments: { bracket_mode?: string | null } | Array<{ bracket_mode?: string | null }> | null
      tournament_bracket_matches: CruceEmbebido | CruceEmbebido[] | null
    }>) {
      const cruce = unaFila(g.tournament_bracket_matches)
      if (!juegaConLlave(unaFila(g.tournaments)?.bracket_mode) || !cruce) continue
      // Walkover y retiro: la adjudicación manda sobre los golpes, nada que avanzar ni auditar. 'jugado' y 'desempate'
      // salen de la tarjeta (`decisionAtadaALaTarjeta`): corregida, se auditan.
      if (cruce.ganador_player_id && !decisionAtadaALaTarjeta(cruce.decision)) continue
      const auditar = torneos.get(g.tournament_id) ?? new Set<string>()
      if (cruce.ganador_player_id && g.ronda_libre_id) auditar.add(g.ronda_libre_id)
      torneos.set(g.tournament_id, auditar)
    }
    for (const [torneoId, auditar] of torneos) await reconciliarLaLlave(svc, torneoId, { auditar })
  } catch (err) {
    void captureError(err, { context: 'llave.tras-cerrar-tarjeta', level: 'error', meta: { rondaIds } })
  }
}

/** Una tarjeta (`avanzarLlaveTrasCerrarTarjetas`). */
export function avanzarLlaveTrasCerrarTarjeta(
  svc: SupabaseClient,
  tarjeta: { rondaId: string; formato: string | null; estado: string | null },
): Promise<void> {
  return avanzarLlaveTrasCerrarTarjetas(svc, [tarjeta])
}
