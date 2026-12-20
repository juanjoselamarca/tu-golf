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
//  2. Cada cruce listo para jugarse sin grupo: `crear_grupo_del_cruce` (bajo `bloquear_llave`, idempotente).
//  3. Cada grupo de un cruce listo sin tarjeta: `materializarGrupoDelTorneo` (la misma tarjeta del inicio: tee por
//     jugador, `hcp_pct`, hándicap de la inscripción, D3) y la tabla de SI del match (LB-22). Si algo falla, la tarjeta
//     se deshace y la próxima pasada la arma.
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
  cruceListoParaJugar, ganadorDelMatchJugado, llaveDesdeFilas, nombreDelGrupoDelCruce, ordenDelGrupoDelCruce,
  type ResultadoDelMatchJugado,
} from '@/golf/torneo/llave'
import { buildMatchResult } from '@/lib/ronda/match'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { leerCrucesDeLaLlave, MENSAJE_TORNEO_SIN_LLAVE, type CruceGuardado } from './llave'
import { leerTorneoParaMaterializar } from './leer-para-iniciar'
import { leerContextoDeMaterializar, materializarGrupoDelTorneo, type ContextoDeMaterializar } from './materializar-grupo'
import { deshacerGrupo, fetchStartGroups, gruposSinTarjeta, START_PLAYER_SELECT, type StartGroup, type StartPlayer } from './startTournament'
import { grupoEnlazadoIncompleto } from './motivo-para-no-iniciar'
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
    const enJuego = torneoAceptaScores(torneo.status)
    if (!enJuego && !FINALIZADO_STATUSES.has(torneo.status ?? '')) return { ok: true, ...r }

    // 1. Avanzar los cruces cuya tarjeta cerró con ganador.
    let cruces = await leerCrucesDeLaLlave(svc, torneoId)
    if (cruces.length === 0) return { ok: true, ...r }
    const llave = llaveDesdeFilas(cruces)
    const conTarjeta = cruces.filter((c) => c.groupId && cruceListoParaJugar(c))
    const tarjetas = conTarjeta.length > 0 ? await leerTarjetasDeLosGrupos(svc, conTarjeta.map((c) => c.groupId as string)) : new Map<string, TarjetaDelGrupo>()
    for (const c of conTarjeta) {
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
    // Cerrado, la llave no sigue armándose: lo que falte lo decide el comité.
    if (!enJuego) return cerrar()

    // 2. Un grupo por cada cruce listo para jugarse que todavía no lo tiene. Se relee: el paso 1 completó cruces.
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

    // 3. La tarjeta de cada grupo de un cruce listo que no la tiene completa (`gruposSinTarjeta`, la del inicio).
    const conGrupo = new Set(listos.map((c) => c.groupId).filter((id): id is string => !!id))
    if (conGrupo.size === 0) return cerrar()
    const { groups, error: gErr } = await fetchStartGroups(svc, torneoId)
    if (gErr) throw gErr
    const pendientes = gruposSinTarjeta(groups).filter((g) => conGrupo.has(g.id))
    if (pendientes.length === 0) return cerrar()
    const porArmar = await soltarEnlacesVencidos(svc, pendientes, fallo, () => { r.paraElComite++ })
    if (porArmar.length === 0) return cerrar()

    const { data: inscritos, error: pErr } = await svc.from('players').select(START_PLAYER_SELECT).eq('tournament_id', torneoId)
    if (pErr) throw new Error(pErr.message)
    const aprobados = ((inscritos ?? []) as unknown as StartPlayer[]).filter((p) => inscritoAprobado(p.status))
    const aprobado = new Set(aprobados.map((p) => p.id))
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
      // fija, la tarjeta se deshace y la próxima pasada la arma de nuevo.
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
function esBaseSinLlave(error: ErrorPg, meta: Record<string, unknown>): boolean {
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
 * de un cruce de una llave que todavía no tiene ganador, pone al día su llave (una vez por torneo). Sin tarjetas de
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
        .select('tournament_id, tournaments(bracket_mode), tournament_bracket_matches(ganador_player_id)')
        .in('ronda_libre_id', rondaIds.slice(i, i + LOTE_DE_IDS))
      if (error) {
        if (esBaseSinLlave(error, { rondas: rondaIds.length })) return
        throw new Error(error.message)
      }
      filas.push(...(data ?? []))
    }
    const torneos = new Set<string>()
    for (const g of filas as Array<{
      tournament_id: string
      tournaments: { bracket_mode?: string | null } | Array<{ bracket_mode?: string | null }> | null
      tournament_bracket_matches: { ganador_player_id: string | null } | Array<{ ganador_player_id: string | null }> | null
    }>) {
      const cruce = unaFila(g.tournament_bracket_matches)
      // El cruce ya tiene ganador (un reintento del aviso, otra pasada): nada que avanzar.
      if (juegaConLlave(unaFila(g.tournaments)?.bracket_mode) && cruce && !cruce.ganador_player_id) torneos.add(g.tournament_id)
    }
    for (const torneoId of torneos) await reconciliarLaLlave(svc, torneoId)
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
