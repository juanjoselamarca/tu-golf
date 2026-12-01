/**
 * src/lib/data/tournaments/tarjetas-que-anoto.ts
 *
 * Las tarjetas de grupo (`rondas_libres`) y el torneo al que pertenecen, vistas desde quien las anota.
 *
 * - `fetchTorneoDeLaTarjeta`: ¿esta ronda es la tarjeta de un grupo de torneo? El scorer lo necesita para dos cosas:
 *   el paso de hoyo sin valor por defecto (`usePasoDeHoyo`, LB-16) y la pestaña Leaderboard con TODAS las parejas del
 *   torneo, leída de `/live` igual que el espectador (LB-15).
 * - `fetchTarjetasQueAnoto`: «Tus tarjetas» de Mi Golf, las rondas en curso donde `admin_user_id` = yo (el anotador
 *   único de #941). Cruza torneos: el 10-dic el anotador del Ryder (1-9) pasa al Padre-Hijo (10-18) desde la misma lista.
 *
 * El vínculo ronda ↔ torneo es `tournament_groups.ronda_libre_id` (lo escribe `materializeGroupScorecard`).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { formatoRealDelTorneo } from '@/golf/formats'
import { filtroQuienAnota } from '@/golf/ronda-libre/permisos'
import { RONDA_EN_CURSO } from '@/golf/ronda-libre/estado-ronda'
import { jugadorFueraDelTorneo } from '@/golf/tournament-status'
import type { EstadoFueraDelRanking } from '@/golf/leaderboard/fuera-del-ranking'

type Lector = Pick<SupabaseClient, 'from'>

export interface TorneoDeLaTarjeta {
  slug: string
  nombre: string
  /** Nombre del grupo de salida («Salida 3», «Match 2»). */
  grupo: string | null
}

/** Un inscrito del grupo con su tarjeta: para marcar «Se retiró» (WD) desde el scorer (frente D2). */
export interface InscritoDeLaTarjeta {
  /** `ronda_libre_jugadores.id` (la tarjeta). */
  jugadorRondaId: string
  /** `players.id` (la inscripción): lo que recibe `withdraw_player`. */
  playerId: string
  /** WD/DQ (`jugadorFueraDelTorneo`); null = compite. */
  fuera: EstadoFueraDelRanking | null
}

/** Lo que el scorer sabe del torneo de su tarjeta. `inscritos` puede faltar en una copia local anterior al frente D2. */
export interface TorneoDeLaTarjetaEnElScorer extends TorneoDeLaTarjeta {
  /** `tournaments.id`: lo que recibe `/api/game`. Falta en una copia local anterior al frente D2. */
  torneoId?: string
  inscritos?: InscritoDeLaTarjeta[]
  /** `tournament_groups.id`: el match en la copa (`destinoDeLaTarjetaEnLaCopa`). Falta en una copia local anterior a LB-I. */
  grupoId?: string
  /** Formato del torneo (`formato_juego`, si no `format` legacy). Falta en una copia local anterior a LB-I. */
  formato?: string
}

type FilaDelGrupoDelScorer = FilaGrupo & {
  id?: string | null
  tournament_group_players: Array<{ player_id: string | null; jugador_ronda_id: string | null; players: { status: string | null } | { status: string | null }[] | null }> | null
}

export interface TarjetaQueAnoto {
  rondaId: string
  codigo: string
  /** El torneo de la tarjeta; null = ronda libre suelta. */
  torneo: TorneoDeLaTarjeta | null
  /** La cancha (título cuando no es de torneo). */
  cancha: string | null
}

type FilaGrupo = {
  ronda_libre_id: string | null
  name: string | null
  tournaments: { slug: string | null; name: string | null } | { slug: string | null; name: string | null }[] | null
}

function torneoDeLaFila(fila: FilaGrupo): TorneoDeLaTarjeta | null {
  const t = Array.isArray(fila.tournaments) ? fila.tournaments[0] : fila.tournaments
  if (!t?.slug) return null
  return { slug: t.slug, nombre: t.name ?? t.slug, grupo: fila.name ?? null }
}

/** Los torneos de un conjunto de rondas, por id de ronda. Un error de la base se propaga. */
async function torneosDeLasRondas(supabase: Lector, rondaIds: readonly string[]): Promise<Map<string, TorneoDeLaTarjeta>> {
  const porRonda = new Map<string, TorneoDeLaTarjeta>()
  if (rondaIds.length === 0) return porRonda
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id, name, tournaments(slug, name)')
    .in('ronda_libre_id', [...rondaIds])
  if (error) throw error
  for (const fila of (data ?? []) as unknown as FilaGrupo[]) {
    const torneo = torneoDeLaFila(fila)
    if (fila.ronda_libre_id && torneo) porRonda.set(fila.ronda_libre_id, torneo)
  }
  return porRonda
}

/**
 * El torneo de la tarjeta de grupo `rondaId`; null si es una ronda libre suelta. Un error de la base se PROPAGA:
 * «no pude preguntar» no es «no es de torneo» (viaja en la carga del scorer, `useRondaGrupoData`: si falla, falla la carga
 * y se reintenta con ella; nunca se toma como ronda libre).
 */
export async function fetchTorneoDeLaTarjeta(supabase: Lector, rondaId: string): Promise<TorneoDeLaTarjetaEnElScorer | null> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('id, ronda_libre_id, name, tournaments(id, slug, name, formato_juego, format), tournament_group_players(player_id, jugador_ronda_id, players(status))')
    .eq('ronda_libre_id', rondaId)
    .limit(1)
  if (error) throw error
  const fila = ((data ?? []) as unknown as FilaDelGrupoDelScorer[])[0]
  const torneo = fila ? torneoDeLaFila(fila) : null
  if (!fila || !torneo) return null
  const inscritos: InscritoDeLaTarjeta[] = []
  for (const tgp of fila.tournament_group_players ?? []) {
    if (!tgp.player_id || !tgp.jugador_ronda_id) continue
    const status = (Array.isArray(tgp.players) ? tgp.players[0] : tgp.players)?.status ?? null
    inscritos.push({ jugadorRondaId: tgp.jugador_ronda_id, playerId: tgp.player_id, fuera: jugadorFueraDelTorneo(status) ? (status as EstadoFueraDelRanking) : null })
  }
  const t = (Array.isArray(fila.tournaments) ? fila.tournaments[0] : fila.tournaments) as
    { id?: string; formato_juego?: string | null; format?: string | null } | null
  const torneoId = t?.id
  // Formato real del torneo (fuente única, la misma que usa el en vivo para mostrar la copa).
  const formato = t ? formatoRealDelTorneo(t) : null
  return {
    ...torneo, ...(torneoId ? { torneoId } : {}), inscritos,
    ...(fila.id ? { grupoId: fila.id } : {}), ...(formato ? { formato } : {}),
  }
}

/** Tope de tarjetas que se listan: un anotador del LB Open tiene 2; más que esto es basura vieja. */
export const MAX_TARJETAS_QUE_ANOTO = 10

/**
 * «Tus tarjetas»: rondas EN CURSO que anota `userId` (`anotaLaRonda`: modo admin y `admin_user_id`), las de torneo primero y, dentro, la más reciente
 * arriba. Un error de la base se propaga (Mi Golf lo captura y no muestra la sección).
 *
 * `torneoIds`: solo las tarjetas de grupo de esos torneos (la portada /evento/[slug] pide las de sus dos torneos). El
 * filtro va en la consulta (join con `tournament_groups`), así el tope no se gasta en tarjetas de otros torneos.
 * Lista vacía = ninguna tarjeta, sin consultar.
 */
export async function fetchTarjetasQueAnoto(
  supabase: Lector,
  userId: string,
  opciones: { torneoIds?: readonly string[] } = {},
): Promise<TarjetaQueAnoto[]> {
  const { torneoIds } = opciones
  if (torneoIds && torneoIds.length === 0) return []
  const columnas: string = torneoIds
    ? 'id, codigo, course_name, created_at, tournament_groups!inner(tournament_id)'
    : 'id, codigo, course_name, created_at'
  const base = supabase
    .from('rondas_libres')
    .select(columnas)
    // El anotador de la tarjeta: la regla de `anotaLaRonda` como filtro (`filtroQuienAnota`), solo en curso.
    .match(filtroQuienAnota(userId))
    .eq('estado', RONDA_EN_CURSO)
  const filtrada = torneoIds ? base.in('tournament_groups.tournament_id', [...torneoIds]) : base
  const { data, error } = await filtrada
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .limit(MAX_TARJETAS_QUE_ANOTO)
  if (error) throw error
  const filas = (data ?? []) as unknown as Array<{ id: string; codigo: string; course_name: string | null }>
  const torneos = await torneosDeLasRondas(supabase, filas.map(f => f.id))
  return ordenarTarjetasQueAnoto(filas.map(f => ({
    rondaId: f.id,
    codigo: f.codigo,
    torneo: torneos.get(f.id) ?? null,
    cancha: f.course_name,
  })))
}

/** Las de torneo primero (el día del evento son las que importan); el resto del orden (reciente arriba) se respeta. */
export function ordenarTarjetasQueAnoto(tarjetas: readonly TarjetaQueAnoto[]): TarjetaQueAnoto[] {
  return [...tarjetas.filter(t => t.torneo), ...tarjetas.filter(t => !t.torneo)]
}

/**
 * Adónde lleva «Anotar» de una tarjeta: al scorer de grupo, que es el de toda tarjeta en modo admin (`anotaLaRonda`);
 * si la ronda resulta individual sin modo admin, el propio scorer redirige (`useRondaGrupoData`).
 */
export function rutaDeLaTarjeta(codigo: string): string {
  return `/ronda-libre/${encodeURIComponent(codigo)}/score-grupo`
}
