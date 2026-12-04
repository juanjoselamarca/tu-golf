// src/lib/data/tournaments/actividad-de-salidas.ts — Cuánto lleva cada tarjeta de grupo de un torneo en juego y cuándo se
// guardó algo por última vez: lo que la «torre de control» del organizador (pestaña En juego) necesita para marcar una
// salida «Sin anotar» (`estadoDeLaSalida`, golf/torneo/estado-de-la-salida.ts).
//
// `updated_at` de `ronda_libre_jugadores` / `ronda_equipos` no se puede leer con la sesión del navegador (grants por
// columna), así que lo lee la ruta del organizador `GET /api/torneos/[slug]/actividad-de-salidas` con service role
// (`leerActividadDeSalidas`) y el panel la pide con `pedirActividadDeSalidas`. «Ahora» viaja con el reloj del servidor.

import type { SupabaseClient } from '@supabase/supabase-js'
import { hoyosJugadosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { isMatchPlayFormat, isSharedBallFormat } from '@/golf/formats'
import { hoyosAnotados } from '@/golf/ronda-libre/progreso-de-ronda'
import type { ScoresDeTarjeta } from '@/golf/ronda-libre/tarjeta-historica'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { TIMEOUT_EN_VIVO_MS } from '@/lib/red/plazos'

export interface ActividadDeTarjeta {
  grupoId: string
  /**
   * Hoyos de la ronda que la tarjeta ya jugó. Bola compartida o match play: los de la fila que más lleva (un hoyo
   * concedido o el golpe de la pareja basta). Individual (cada jugador su fila): los del jugador que MENOS lleva entre
   * los que siguen en juego (un retirado no cuenta): la tarjeta termina cuando termina el último.
   */
  hoyosJugados: number
  totalHoyos: number
  /** Lo último guardado en la tarjeta (ISO); null = el grupo no tiene tarjeta o no hay filas. */
  ultimaAnotacion: string | null
  /** Ids de `ronda_equipos` de la tarjeta (bola compartida): para ubicar a cada pareja del leaderboard en su salida. */
  equipoIds: string[]
}

export interface ActividadDeSalidas {
  /** Reloj del servidor al leer (ISO). */
  ahora: string
  tarjetas: ActividadDeTarjeta[]
}

interface FilaConScores { scores: ScoresDeTarjeta | null; updated_at: string | null }
interface FilaGrupo {
  id: string
  rondas_libres: {
    hoyo_inicio: number | null
    holes: number | null
    formato_juego: string | null
    ronda_libre_jugadores: Array<FilaConScores & { id: string }> | null
    ronda_equipos: Array<FilaConScores & { id: string }> | null
    /** Jugadores retirados (WD) de la tarjeta. */
    ronda_libre_retiros: Array<{ jugador_id: string }> | null
  } | null
}

/** La actividad de una tarjeta a partir de sus filas. Exportada para los tests. */
export function actividadDeLaTarjeta(g: FilaGrupo): ActividadDeTarjeta {
  const r = g.rondas_libres
  if (!r) return { grupoId: g.id, hoyosJugados: 0, totalHoyos: 0, ultimaAnotacion: null, equipoIds: [] }
  const totalHoyos = r.holes ?? 0
  const hoyos = totalHoyos > 0 ? hoyosJugadosDeLaRonda(r.hoyo_inicio, totalHoyos) : []
  const jugadores = r.ronda_libre_jugadores ?? []
  const filas: FilaConScores[] = [...jugadores, ...(r.ronda_equipos ?? [])]
  let ultima: number | null = null
  for (const f of filas) {
    const ms = f.updated_at ? Date.parse(f.updated_at) : NaN
    if (Number.isFinite(ms) && (ultima == null || ms > ultima)) ultima = ms
  }
  return {
    grupoId: g.id,
    hoyosJugados: hoyosJugadosDeLaTarjeta(r.formato_juego, jugadores, filas, new Set((r.ronda_libre_retiros ?? []).map((x) => x.jugador_id)), hoyos, totalHoyos),
    totalHoyos,
    ultimaAnotacion: ultima == null ? null : new Date(ultima).toISOString(),
    equipoIds: (r.ronda_equipos ?? []).map((e) => e.id),
  }
}

function hoyosJugadosDeLaTarjeta(
  formato: string | null, jugadores: ReadonlyArray<FilaConScores & { id: string }>, filas: readonly FilaConScores[],
  retirados: ReadonlySet<string>, hoyos: readonly number[], totalHoyos: number,
): number {
  if (isSharedBallFormat(formato) || isMatchPlayFormat(formato)) {
    return filas.reduce((n, f) => Math.max(n, hoyosAnotados(f.scores, hoyos)), 0)
  }
  const enJuego = jugadores.filter((j) => !retirados.has(j.id))
  // Todos retirados: no queda nadie por jugar.
  if (enJuego.length === 0) return jugadores.length > 0 ? totalHoyos : 0
  return Math.min(...enJuego.map((j) => hoyosAnotados(j.scores, hoyos)))
}

/** Con service role (solo desde la ruta del organizador). Lanza si la lectura falla. */
export async function leerActividadDeSalidas(svc: Pick<SupabaseClient, 'from'>, tournamentId: string): Promise<ActividadDeSalidas> {
  const { data, error } = await svc
    .from('tournament_groups')
    .select('id, rondas_libres(hoyo_inicio, holes, formato_juego, ronda_libre_jugadores(id, scores, updated_at), ronda_equipos(id, scores, updated_at), ronda_libre_retiros(jugador_id))')
    .eq('tournament_id', tournamentId)
  if (error) throw new Error(error.message)
  return { ahora: new Date().toISOString(), tarjetas: ((data ?? []) as unknown as FilaGrupo[]).map(actividadDeLaTarjeta) }
}

export type LecturaDeActividad =
  | { estado: 'ok'; actividad: ActividadDeSalidas }
  /** Sin señal, servidor caído o respuesta rara: el próximo ciclo reintenta. */
  | { estado: 'error' }

function esActividad(x: unknown): x is ActividadDeSalidas {
  const a = x as Partial<ActividadDeSalidas> | null
  return !!a && typeof a.ahora === 'string' && Array.isArray(a.tarjetas)
}

/** Desde el panel (con la cookie de sesión). Nunca lanza. */
export async function pedirActividadDeSalidas(slug: string): Promise<LecturaDeActividad> {
  try {
    const { res, json } = await fetchJsonConPlazo(`/api/torneos/${encodeURIComponent(slug)}/actividad-de-salidas`, { credentials: 'same-origin' }, TIMEOUT_EN_VIVO_MS)
    if (!res.ok || !esActividad(json)) return { estado: 'error' }
    return { estado: 'ok', actividad: json }
  } catch {
    return { estado: 'error' }
  }
}
