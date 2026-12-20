// src/lib/data/tournaments/llave-reconciliar.ts
//
// Avanzar la llave de match play con el torneo en juego (plan docs/superpowers/plans/2026-12-19-llaves-match-play.md §5,
// «Avanzar»). `reconciliarLaLlave` recalcula TODO desde la base, sin nada del cliente, y es idempotente: correrla dos
// veces (o dos a la vez) deja lo mismo. Lo llaman el organizador (POST …/llave/reconciliar), el servidor después de que
// se cierra la tarjeta de un cruce (`avanzarLlaveTrasCerrarTarjeta`, desde /api/push/round-update) y, más adelante, el
// panel y la vista: nada depende de un teléfono.
//
//  1. Cada cruce por jugarse con grupo y su tarjeta CERRADA: el ganador lo dice el motor (`buildMatchResult` →
//     `ganadorDelMatchJugado`, la cadena de la copa). Con ganador, `avanzar_llave` (decisión 'jugado', el texto del
//     resultado: «4&3», «1 UP»). AS al último hoyo o cerrada sin terminar: queda para el comité (D1), nunca aquí.
//  2. Cada cruce listo para jugarse sin grupo: `crear_grupo_del_cruce` (bajo `bloquear_llave`, idempotente).
//  3. Cada grupo de un cruce listo sin tarjeta: `materializarGrupoDelTorneo` (la misma tarjeta del inicio: tee por
//     jugador, `hcp_pct`, hándicap de la inscripción, D3) y la tabla de SI del match (LB-22). Si algo falla, la tarjeta
//     se deshace y la próxima pasada la arma.
// Todo UPDATE de cruces va por RPC (las que toman `bloquear_llave`); un deadlock (40P01) se reintenta.

import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import type { ErrorPg } from '@/lib/data/pg-errors'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { inscritoAprobado } from '@/golf/tournament-status'
import { fechaHoyChile, torneoAceptaScores } from '@/golf/tournament-live-status'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { parDelMatch } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'
import { isMatchPlayFormat, resolveFormatoJuego } from '@/golf/formats'
import {
  cruceListoParaJugar, ganadorDelMatchJugado, llaveDesdeFilas, nombreDelGrupoDelCruce, ordenDelGrupoDelCruce,
  type ResultadoDelMatchJugado,
} from '@/golf/torneo/llave'
import { buildMatchResult } from '@/lib/ronda/match'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { leerCrucesDeLaLlave, leerModoDeLlave, MENSAJE_TORNEO_SIN_LLAVE, type CruceGuardado } from './llave'
import { leerTorneoParaMaterializar } from './leer-para-iniciar'
import { leerContextoDeMaterializar, materializarGrupoDelTorneo, type ContextoDeMaterializar } from './materializar-grupo'
import { deshacerGrupo, fetchStartGroups, START_PLAYER_SELECT, type StartPlayer } from './startTournament'
import { fijarTablasDeSiDeLosMatches } from './tabla-si-del-match'

export const MENSAJE_RECONCILIAR_ERROR = 'No se pudo poner al día la llave. Intenta de nuevo.'

/** Reintentos de una RPC de la llave ante un deadlock (40P01) con otra escritura de la llave o de los grupos. */
export const REINTENTOS_RPC_LLAVE = 3

/** Llama a una RPC de la llave y la reintenta si choca en deadlock (40P01). */
export async function rpcDeLaLlave<T>(llamar: () => PromiseLike<{ data: T | null; error: ErrorPg }>): Promise<{ data: T | null; error: ErrorPg }> {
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

interface TarjetaDelGrupo {
  codigo: string
  estado: string | null
  /** jugador_ronda_id → player_id (el enlace del inicio). */
  playerDeFila: Map<string, string>
}

/** La tarjeta de cada grupo pedido (los sin tarjeta no aparecen). Lanza si una lectura falla. */
async function leerTarjetasDeLosGrupos(svc: SupabaseClient, groupIds: readonly string[]): Promise<Map<string, TarjetaDelGrupo>> {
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
    tarjetas.set(g.id, { codigo: r.codigo, estado: r.estado, playerDeFila })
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
async function resultadoDeLaTarjeta(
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
 * Pone al día la llave del torneo (ver la cabecera). Sin llave: 409. Con el torneo sin empezar o ya cerrado no hace
 * nada (antes de iniciar, la llave se arma; cerrado, no se juega). Lo que no pudo hacer queda en Sentry y la respuesta
 * es 500: reintentar es seguro.
 */
export async function reconciliarLaLlave(svc: SupabaseClient, torneoId: string): Promise<ResultadoDeReconciliar> {
  const meta = { tournamentId: torneoId }
  const r = { avanzados: 0, gruposCreados: 0, tarjetasCreadas: 0, paraElComite: 0 }
  let fallas = 0
  const fallo = (context: string, err: unknown, extra: Record<string, unknown> = {}) => {
    fallas++
    void captureError(err, { context: `llave.reconciliar.${context}`, level: 'error', meta: { ...meta, ...extra } })
  }
  try {
    const torneo = await leerTorneoParaMaterializar(svc, torneoId)
    if (!torneo) return { ok: false, status: 404, error: 'Torneo no encontrado' }
    if (!juegaConLlave(torneo.bracket_mode)) return { ok: false, status: 409, error: MENSAJE_TORNEO_SIN_LLAVE }
    if (!torneoAceptaScores(torneo.status)) return { ok: true, ...r }

    // 1. Avanzar los cruces cuya tarjeta cerró con ganador.
    let cruces = await leerCrucesDeLaLlave(svc, torneoId)
    if (cruces.length === 0) return { ok: true, ...r }
    const llave = llaveDesdeFilas(cruces)
    const enJuego = cruces.filter((c) => c.groupId && cruceListoParaJugar(c))
    const tarjetas = enJuego.length > 0 ? await leerTarjetasDeLosGrupos(svc, enJuego.map((c) => c.groupId as string)) : new Map<string, TarjetaDelGrupo>()
    for (const c of enJuego) {
      const tarjeta = tarjetas.get(c.groupId as string)
      if (!tarjeta || !esRondaCerrada(tarjeta.estado)) continue
      try {
        const { resultado, texto } = await resultadoDeLaTarjeta(svc, c, tarjeta)
        if (resultado?.estado !== 'ganado') {
          if (resultado) r.paraElComite++
          continue
        }
        const { error } = await rpcDeLaLlave(() => svc.rpc('avanzar_llave', {
          p_match_id: c.id, p_ganador: resultado.ganador, p_decision: 'jugado', p_resultado: texto, p_por: null,
        }))
        if (error) fallo('avanzar', error, { ronda: c.ronda, posicion: c.posicion })
        else r.avanzados++
      } catch (err) {
        fallo('leer-tarjeta', err, { ronda: c.ronda, posicion: c.posicion })
      }
    }

    // 2. Un grupo por cada cruce listo para jugarse que todavía no lo tiene.
    if (r.avanzados > 0) cruces = await leerCrucesDeLaLlave(svc, torneoId)
    const listos = cruces.filter((c) => cruceListoParaJugar(c))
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

    // 3. La tarjeta de cada grupo de un cruce listo que no la tiene.
    const conGrupo = new Set(listos.map((c) => c.groupId).filter((id): id is string => !!id))
    if (conGrupo.size === 0) return cerrar()
    const { groups, error: gErr } = await fetchStartGroups(svc, torneoId)
    if (gErr) throw gErr
    const sinTarjeta = groups.filter((g) => conGrupo.has(g.id) && !g.ronda_libre_id)
    if (sinTarjeta.length === 0) return cerrar()

    const { data: inscritos, error: pErr } = await svc.from('players').select(START_PLAYER_SELECT).eq('tournament_id', torneoId)
    if (pErr) throw new Error(pErr.message)
    const aprobados = ((inscritos ?? []) as unknown as StartPlayer[]).filter((p) => inscritoAprobado(p.status))
    const aprobado = new Set(aprobados.map((p) => p.id))
    // El cruce de una ronda siguiente se juega otro día: su tarjeta lleva la fecha en que nace.
    const contexto: ContextoDeMaterializar = await leerContextoDeMaterializar(svc, torneo, fechaHoyChile(new Date()))
    const deMatch = isMatchPlayFormat(resolveFormatoJuego(torneo))
    for (const grupo of sinTarjeta) {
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
      // Match play neto: la tabla de SI del match es la carta del que recibe golpes (LB-22), como en el inicio.
      if (deMatch && !(await fijarTablasDeSiDeLosMatches(svc, [res.rondaId], contexto.teesDelTorneo))) {
        await deshacerGrupo(svc, res.groupId, res.rondaId, res.jugadorRondaIds)
        fallo('tabla-si', new Error('no se pudo fijar la tabla de SI del match'), { grupo: grupo.name })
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

/**
 * Después de que se cierra una tarjeta (el cierre es una RPC del anotador; el servidor se entera por el aviso de
 * /api/push/round-update): si es la de un cruce de una llave, la pone al día. Una ronda que no es match play no hace
 * ninguna consulta; una de match play, una (¿es de un torneo con llave?). Nunca lanza: el cierre ya está confirmado y
 * lo que falle aquí lo recupera la reconciliación del panel o de la vista.
 */
export async function avanzarLlaveTrasCerrarTarjeta(
  svc: SupabaseClient,
  tarjeta: { rondaId: string; formato: string | null; estado: string | null },
): Promise<void> {
  if (!esRondaCerrada(tarjeta.estado) || !isMatchPlayFormat(tarjeta.formato)) return
  try {
    const { data, error } = await svc.from('tournament_groups').select('tournament_id').eq('ronda_libre_id', tarjeta.rondaId).limit(1)
    if (error) throw new Error(error.message)
    const torneoId = ((data ?? []) as Array<{ tournament_id: string }>)[0]?.tournament_id
    if (!torneoId || !juegaConLlave(await leerModoDeLlave(svc, torneoId))) return
    await reconciliarLaLlave(svc, torneoId)
  } catch (err) {
    void captureError(err, { context: 'llave.tras-cerrar-tarjeta', level: 'error', meta: { rondaId: tarjeta.rondaId } })
  }
}
