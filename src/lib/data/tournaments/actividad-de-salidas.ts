// src/lib/data/tournaments/actividad-de-salidas.ts — Cuánto lleva cada tarjeta de grupo de un torneo en juego y cuándo se
// guardó algo por última vez: lo que la «torre de control» del organizador (pestaña En juego) necesita para marcar una
// salida «Sin anotar» (`estadoDeLaSalida`, golf/torneo/estado-de-la-salida.ts).
//
// `updated_at` de `ronda_libre_jugadores` / `ronda_equipos` no se puede leer con la sesión del navegador (grants por
// columna), así que lo lee la ruta del organizador `GET /api/torneos/[slug]/actividad-de-salidas` con service role
// (`leerActividadDeSalidas`) y el panel la pide con `pedirActividadDeSalidas`. «Ahora» viaja con el reloj del servidor.

import type { SupabaseClient } from '@supabase/supabase-js'
import { hoyosJugadosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { hoyosAnotados } from '@/golf/ronda-libre/progreso-de-ronda'
import type { ScoresDeTarjeta } from '@/golf/ronda-libre/tarjeta-historica'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { TIMEOUT_EN_VIVO_MS } from '@/lib/red/plazos'

export interface ActividadDeTarjeta {
  grupoId: string
  /** Hoyos de la ronda con algo anotado en alguna fila de la tarjeta (jugador o equipo). */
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
    ronda_libre_jugadores: FilaConScores[] | null
    ronda_equipos: Array<FilaConScores & { id: string }> | null
  } | null
}

/** La actividad de una tarjeta a partir de sus filas. Exportada para los tests. */
export function actividadDeLaTarjeta(g: FilaGrupo): ActividadDeTarjeta {
  const r = g.rondas_libres
  if (!r) return { grupoId: g.id, hoyosJugados: 0, totalHoyos: 0, ultimaAnotacion: null, equipoIds: [] }
  const totalHoyos = r.holes ?? 0
  const hoyos = totalHoyos > 0 ? hoyosJugadosDeLaRonda(r.hoyo_inicio, totalHoyos) : []
  const filas: FilaConScores[] = [...(r.ronda_libre_jugadores ?? []), ...(r.ronda_equipos ?? [])]
  let hoyosJugados = 0
  let ultima: number | null = null
  for (const f of filas) {
    hoyosJugados = Math.max(hoyosJugados, hoyosAnotados(f.scores, hoyos))
    const ms = f.updated_at ? Date.parse(f.updated_at) : NaN
    if (Number.isFinite(ms) && (ultima == null || ms > ultima)) ultima = ms
  }
  return {
    grupoId: g.id,
    hoyosJugados,
    totalHoyos,
    ultimaAnotacion: ultima == null ? null : new Date(ultima).toISOString(),
    equipoIds: (r.ronda_equipos ?? []).map((e) => e.id),
  }
}

/** Con service role (solo desde la ruta del organizador). Lanza si la lectura falla. */
export async function leerActividadDeSalidas(svc: Pick<SupabaseClient, 'from'>, tournamentId: string): Promise<ActividadDeSalidas> {
  const { data, error } = await svc
    .from('tournament_groups')
    .select('id, rondas_libres(hoyo_inicio, holes, ronda_libre_jugadores(scores, updated_at), ronda_equipos(id, scores, updated_at))')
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
