// src/lib/data/tournaments/groups.ts
//
// Capa de datos ÚNICA para tournament_groups + tournament_group_players
// (armado de grupos/parejas del torneo). Antes el hook `useGroups` hacía
// `supabase.from()` inline con su PROPIO SELECT, divergente del que vivía acá
// (que unía nombres en DB y no traía el id de la membresía). Unificado: esta
// capa es la fuente única del SELECT y de las mutaciones; el hook sólo orquesta
// estado + mapea a la vista.
//
// Corre con el client del navegador. RLS ya gobierna el acceso: policy
// "Organizer manage" limita las escrituras al organizador; "Public read"
// permite el listado.

import type { SupabaseClient } from '@supabase/supabase-js'
import { hoyEnChile, horaDeSalidaEnChile } from '@/lib/fecha-chile'

/**
 * SELECT único de grupos. Incluye el id de la membresía
 * (`tournament_group_players.id`) porque la UI lo usa como key de lista. Los
 * nombres de jugador NO se unen en DB: el hook los resuelve del prop `players`
 * ya cargado (evita un join extra de profiles). `jugador_ronda_id`, `handicap_comite` y `anotador_user_id` dejan
 * que el panel calcule el motivo para no iniciar igual que la ruta de inicio (`fetchStartGroups`).
 */
export const GROUPS_SELECT =
  'id, name, tee_time, sort_order, ronda_libre_id, handicap_comite, anotador_user_id, tournament_group_players(id, player_id, jugador_ronda_id)'

export interface GroupMembershipRow {
  id: string
  player_id: string
  /** Su fila en la tarjeta del grupo (se llena al iniciar). La usa el motivo para no iniciar. */
  jugador_ronda_id?: string | null
}

export interface GroupRow {
  id: string
  name: string
  tee_time: string | null
  sort_order: number
  ronda_libre_id: string | null
  handicap_comite?: number | null
  anotador_user_id?: string | null
  tournament_group_players?: GroupMembershipRow[]
}

/** Lista los grupos del torneo ordenados por sort_order. */
export async function listGroups(
  supabase: SupabaseClient,
  tournamentId: string
): Promise<GroupRow[]> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select(GROUPS_SELECT)
    .eq('tournament_id', tournamentId)
    // El orden del panel (orden-de-grupos.ts): `sort_order` puede repetirse, el id desempata.
    .order('sort_order')
    .order('id')
  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as GroupRow[]
}

export interface CreateGroupInput {
  tournamentId: string
  name: string
  teeTime: string | null
  sortOrder: number
}

/** Crea un grupo. */
export async function createGroup(
  supabase: SupabaseClient,
  input: CreateGroupInput
): Promise<void> {
  const { error } = await supabase.from('tournament_groups').insert({
    tournament_id: input.tournamentId,
    name: input.name,
    tee_time: input.teeTime,
    sort_order: input.sortOrder,
  })
  if (error) throw new Error(error.message)
}

/** Borra un grupo por id (cascade elimina sus membresías). */
export async function deleteGroup(supabase: SupabaseClient, groupId: string): Promise<void> {
  const { error } = await supabase.from('tournament_groups').delete().eq('id', groupId)
  if (error) throw new Error(error.message)
}

/**
 * El día (AAAA-MM-DD, en Chile) en que se escribe la hora `hhmm` de una salida. Dos grupos «a las 8:20» son una salida
 * solo si es el mismo instante (`mismaSalida`), y la fecha del torneo pudo cambiar (o venir vacía) después de generarlas:
 * 1. Si otro grupo ya sale a `hhmm` (en Chile), el día de ese grupo (el más tardío si hay varios): la hora nueva se une
 *    a ESA salida aunque haya salidas en días mezclados (un «Generar horarios» cortado a medias, una pestaña vieja).
 * 2. Si no, el de la salida MÁS TARDÍA que ya existe. 3. Sin ninguna salida con fecha: `dateStart`, o hoy.
 * `salvoId`: el grupo cuya hora se está cambiando no cuenta. `tournament_groups` no distingue rondas (una sola ronda por
 * torneo): «la más tardía» no mezcla días de juego. FUENTE ÚNICA de useGroups (hora a mano, «+ Agregar») y del armado
 * rápido (pareja, «Armar matches»).
 */
export function diaDeLasSalidas(
  grupos: ReadonlyArray<{ id: string; tee_time: string | null | undefined }>,
  dateStart: string | null | undefined,
  salvoId?: string,
  hhmm?: string,
): string {
  const buscada = hhmm != null ? minutosDelDia(hhmm) : null
  let ultima: number | null = null
  let ultimaALaHora: number | null = null
  for (const g of grupos) {
    if (g.id === salvoId || !g.tee_time?.includes('T')) continue
    const t = Date.parse(g.tee_time)
    if (!Number.isFinite(t)) continue
    if (ultima == null || t > ultima) ultima = t
    const hora = horaDeSalidaEnChile(g.tee_time)
    if (buscada != null && hora != null && minutosDelDia(hora) === buscada && (ultimaALaHora == null || t > ultimaALaHora)) ultimaALaHora = t
  }
  const dia = ultimaALaHora ?? ultima
  return dia != null ? hoyEnChile(new Date(dia)) : dateStart || hoyEnChile()
}

/** «8:05» / «08:05» → minutos desde medianoche; NaN si no es una hora. */
function minutosDelDia(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : Number.NaN
}

/**
 * Convierte la hora "HH:MM" que escribe el organizador (hora de Chile, la del torneo) al instante que se guarda en
 * `tournament_groups.tee_time` (TIMESTAMPTZ): ISO con `Z`. Misma zona que la lectura (`horaDeSalidaEnChile`):
 * un organizador con el navegador en otra zona escribe 08:10 y todos leen 08:10.
 *
 * Antes se mandaba `YYYY-MM-DDTHH:MM:00` sin zona y Postgres lo tomaba como UTC: un grupo creado
 * a las 08:10 en Chile salía a las 05:10 en la hoja de salida y en la lista de grupos (03-nov-2026).
 */
export function teeTimeDesdeHoraLocal(fecha: string, hhmm: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha)
  const h = /^(\d{1,2}):(\d{2})$/.exec(hhmm)
  if (!m || !h || Number(h[1]) > 23 || Number(h[2]) > 59) throw new Error(`Hora de salida inválida: ${fecha} ${hhmm}`)
  const comoUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(h[1]), Number(h[2]))
  // Dos pasadas: el desfase de Chile depende del instante (horario de verano).
  let instante = comoUtc - desfaseDeChile(comoUtc)
  instante = comoUtc - desfaseDeChile(instante)
  return new Date(instante).toISOString()
}

/** Cuánto adelanta la hora de pared de Chile a UTC en ese instante, en ms (negativo: -3 h o -4 h). */
function desfaseDeChile(instante: number): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santiago', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instante))
  const n = (t: string) => Number(partes.find((p) => p.type === t)?.value)
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - Math.floor(instante / 1000) * 1000
}

/** Cambia el nombre de un grupo (antes de iniciar: el inicio lo copia a la tarjeta de equipo). */
export async function setGroupName(supabase: SupabaseClient, groupId: string, name: string): Promise<void> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .update({ name })
    .eq('id', groupId)
    .select('id')
  if (error) throw new Error(error.message)
  // Sin permiso (RLS) el update no da error: no toca ninguna fila.
  if (!data?.length) throw new Error('No se guardó el nombre.')
}

/** Fija el horario de salida (tee time) de un grupo. */
export async function setGroupTeeTime(
  supabase: SupabaseClient,
  groupId: string,
  teeTime: string | null
): Promise<void> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .update({ tee_time: teeTime })
    .eq('id', groupId)
    .select('id')
  if (error) throw new Error(error.message)
  // Sin permiso (RLS) el update no da error: no toca ninguna fila. Eso no es «guardado».
  if (!data?.length) throw new Error('No se guardó la hora de salida.')
}

/**
 * Fija (o quita, con null) quién anota la tarjeta de esos grupos (`tournament_groups.anotador_user_id`). Antes del
 * inicio: el inicio lo copia a la tarjeta. Con la tarjeta ya armada se cambia con `cambiarAnotadorDeGrupo`.
 * No usa esa RPC porque ella exige tarjeta armada, no acepta null ni varios grupos; acá no hay tarjeta que proteger y
 * el inicio vuelve a validar al anotador (`motivoAnotadores` → `puedeAnotarElGrupo`): un jugador con cuenta de esa
 * salida, el organizador u otra cuenta que no juegue el torneo.
 */
export async function setGroupsAnotador(
  supabase: SupabaseClient,
  groupIds: readonly string[],
  userId: string | null,
): Promise<void> {
  if (groupIds.length === 0) return
  const { data, error } = await supabase
    .from('tournament_groups')
    .update({ anotador_user_id: userId })
    .in('id', [...groupIds])
    // La tarjeta ya armada tiene su propio anotador: este campo ya no la cambia.
    .is('ronda_libre_id', null)
    .select('id')
  if (error) throw new Error(error.message)
  // Sin permiso (RLS) o con el torneo ya iniciado no toca ninguna fila y no da error: no es «guardado».
  if (!data?.length) throw new Error('No se guardó el anotador.')
}

/**
 * Reasigna un jugador a un grupo: lo saca de CUALQUIER grupo previo (regla
 * "1 jugador ≤ 1 grupo") y, si `groupId` no es null, lo inserta en el elegido.
 * `groupId === null` = sólo quitarlo. No atómico (delete-then-insert), aceptable
 * para el armado por un único organizador; un duplicado (doble click) no se
 * trata como error porque el jugador ya quedó donde se pidió.
 */
export async function assignPlayerToGroup(
  supabase: SupabaseClient,
  playerId: string,
  groupId: string | null
): Promise<void> {
  const { error: delErr } = await supabase
    .from('tournament_group_players')
    .delete()
    .eq('player_id', playerId)
  if (delErr) throw new Error(delErr.message)

  if (!groupId) return

  const { error: insErr } = await supabase
    .from('tournament_group_players')
    .insert({ group_id: groupId, player_id: playerId })
  if (insErr && !insErr.message.toLowerCase().includes('duplicate')) {
    throw new Error(insErr.message)
  }
}

/**
 * Crea varios grupos en UNA escritura (todos o ninguno) y devuelve el id de cada uno, en el orden pedido. Los nombres
 * tienen que ser distintos entre sí: con ellos se emparejan los ids que devuelve la base.
 */
export async function createGroups(supabase: SupabaseClient, inputs: readonly CreateGroupInput[]): Promise<string[]> {
  if (inputs.length === 0) return []
  const { data, error } = await supabase
    .from('tournament_groups')
    .insert(inputs.map((i) => ({ tournament_id: i.tournamentId, name: i.name, tee_time: i.teeTime, sort_order: i.sortOrder })))
    .select('id, name')
  if (error) throw new Error(error.message)
  const porNombre = new Map((data ?? []).map((r: { id: string; name: string }) => [r.name, r.id]))
  return inputs.map((i) => {
    const id = porNombre.get(i.name)
    if (!id) throw new Error('No se crearon los grupos.')
    return id
  })
}

/**
 * Pone a varios inscritos SIN grupo en sus grupos en UNA escritura (todos o ninguno). La base no impide que un jugador
 * quede en dos grupos (el UNIQUE es por grupo-jugador): quien llama planifica sobre una lectura recién hecha.
 */
export async function addPlayersToGroups(
  supabase: SupabaseClient,
  filas: ReadonlyArray<{ groupId: string; playerId: string }>,
): Promise<void> {
  if (filas.length === 0) return
  const { data, error } = await supabase
    .from('tournament_group_players')
    .insert(filas.map((f) => ({ group_id: f.groupId, player_id: f.playerId })))
    .select('id')
  if (error) throw new Error(error.message)
  if ((data?.length ?? 0) !== filas.length) throw new Error('No se guardaron los jugadores del grupo.')
}

/**
 * Cambia quién ocupa cada fila de `tournament_group_players`, en UN solo statement (upsert por id): el intercambio
 * de dos jugadores entre dos grupos queda entero o no queda (nunca uno en dos grupos ni un grupo sin uno). Cada fila
 * conserva su grupo; cambia el jugador. Con un solo elemento, entra un inscrito sin grupo en el lugar de otro.
 */
export async function reemplazarJugadoresEnGrupos(
  supabase: SupabaseClient,
  filas: ReadonlyArray<{ filaId: string; groupId: string; playerId: string }>,
): Promise<void> {
  if (filas.length === 0) return
  const { data, error } = await supabase
    .from('tournament_group_players')
    .upsert(filas.map((f) => ({ id: f.filaId, group_id: f.groupId, player_id: f.playerId })), { onConflict: 'id' })
    .select('id')
  if (error) throw new Error(error.message)
  if ((data?.length ?? 0) !== filas.length) throw new Error('No se guardó el cambio.')
}

/**
 * Borra el hándicap que el comité escribió para esos grupos (cambió quién integra la pareja: el número ya no es de
 * ellos). Solo antes del inicio (`ronda_libre_id` null): después, la tarjeta ya lo copió y el panel no lo toca.
 * Va desde el cliente: la policy «Organizer manage tournament_groups» deja al organizador hacer este UPDATE (verificado
 * en la base de pruebas el 08-dic: 2 de 2 filas; un anónimo recibe «permission denied»). No hay forma de ir en la misma
 * escritura que el cambio (otra tabla) sin una RPC nueva; por eso el hook distingue esta etapa al fallar.
 */
export async function limpiarHandicapDelComite(supabase: SupabaseClient, groupIds: readonly string[]): Promise<void> {
  if (groupIds.length === 0) return
  const { data, error } = await supabase
    .from('tournament_groups')
    .update({ handicap_comite: null })
    .in('id', [...groupIds])
    .is('ronda_libre_id', null)
    .select('id')
  if (error) throw new Error(error.message)
  // RLS o un grupo ya iniciado filtran sin error: 0 filas no es «borrado».
  if ((data?.length ?? 0) !== groupIds.length) throw new Error('No se borró el HCP de pareja.')
}

/**
 * Fija la hora de salida de cada grupo, en orden: `porSalida` grupos comparten hora (`horasDeSalida`). La usan
 * «Generar horarios» y los atajos del armado. Si se corta a medio camino, quien llama relee los grupos.
 */
export async function escribirHorasDeSalida(
  supabase: SupabaseClient,
  groupIds: readonly string[],
  fecha: string | readonly string[],
  horas: readonly string[],
): Promise<void> {
  for (let i = 0; i < groupIds.length; i++) {
    try {
      await setGroupTeeTime(supabase, groupIds[i], teeTimeDesdeHoraLocal(typeof fecha === 'string' ? fecha : fecha[i], horas[i]))
    } catch (e) {
      throw new ErrorAlEscribirHoras(i, e)
    }
  }
}

/** Se cortó `escribirHorasDeSalida`: `escritas` grupos ya tienen la hora nueva y el resto conserva la vieja. */
export class ErrorAlEscribirHoras extends Error {
  constructor(readonly escritas: number, readonly causa: unknown) {
    super(causa instanceof Error ? causa.message : String(causa))
    this.name = 'ErrorAlEscribirHoras'
  }
}

/** ¿Quedaron unas horas nuevas y otras viejas? Entonces el aviso pide volver a generarlas (no «no se generaron»). */
export function quedaronHorasAMedias(e: unknown): boolean {
  return e instanceof ErrorAlEscribirHoras && e.escritas > 0
}

/**
 * Prefijo del error con que la base rechaza mover, sacar o borrar con el torneo iniciado (triggers
 * `grupos_fijos_*`, migración 20261117120000). Lo ve, por ejemplo, una pestaña abierta antes del inicio (#810).
 */
export const ERROR_GRUPOS_FIJOS_PREFIJO = 'El torneo ya empezó'

export function esErrorGruposFijos(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  return msg.startsWith(ERROR_GRUPOS_FIJOS_PREFIJO)
}
