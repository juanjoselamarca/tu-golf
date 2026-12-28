/**
 * src/lib/data/tournaments/hcp-de-juego-del-match.ts
 *
 * El HCP con que cada inscrito JUEGA su match, para la tarjeta del match en Grupos (inbox Juanjo 10-dic e9ac46ab: «quién
 * le da palo a quién»). Lo que se muestra es lo que se juega: el match de un torneo se puntúa en la tarjeta del grupo
 * (una ronda libre) con `courseHandicapsDeRonda`, y esta función llama a ESA cadena, no a una copia. La tarjeta que
 * evalúa se arma con las mismas fuentes que el inicio (`materializeGroupScorecard`): la ronda
 * (`rondaDeLaTarjetaDelGrupo`, con la ronda 1 de `resolveRoundPlayConfig`), la fila de cada inscrito
 * (`filaDeLaTarjetaDelInscrito`, con los tees de `contextoTeesDelTorneo`) y el índice que el inicio le completa desde
 * su perfil (`completarIndicesInscritos` ⇔ `datoDeHandicapDelInscrito`). El par de la ronda sale de
 * `cargarHoyosDelScorer`, igual que en el scorer.
 *
 * Solo match play neto y WHS: en gross nadie recibe golpes, y en raw lo inscrito es un hándicap viejo que la tarjeta no
 * usa tal cual (no se muestra un número que no es el que se juega).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { modoDeJuego } from '@/golf/core/rules'
import { datoDeHandicapDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import type { PlayerForCourseHcp } from '@/golf/core/compute-player-course-hcp'
import { matchConGolpes } from '@/golf/torneo/ventaja-del-match'
import { filaDeLaTarjetaDelInscrito, rondaDeLaTarjetaDelGrupo, type TorneoDeLaTarjeta } from '@/golf/torneo/tarjeta-del-grupo'
import { resolveRoundPlayConfig, type TournamentRoundBase } from '@/golf/tournament-rounds'
import { courseHandicapsDeRonda } from '@/lib/data/ronda-libre'
import { cargarHoyosDelScorer } from '@/lib/data/ronda-libre-scorer'
import { contextoTeesDelTorneo } from './contexto-tees-del-torneo'

/** El torneo tal como lo necesita la tarjeta (todas las columnas que deciden el HCP, sin `?`). */
export type TorneoParaHcpDeJuego = TorneoDeLaTarjeta & TournamentRoundBase & {
  hcp_calc_mode: string | null | undefined
}

/** El inscrito: su índice (y el de su perfil), su cuenta y lo que resuelve su tee. */
export type InscritoParaHcpDeJuego = Pick<PlayerForCourseHcp, 'tee_id' | 'categories' | 'genero'> & {
  id: string
  user_id?: string | null
  handicap_at_registration: number | null
  profiles: { indice: number | null } | null
}

/** Con qué juega su match: el HCP que reparte los golpes. Con `sinIndice` ese número no es un hándicap: no se muestra. */
export interface HcpDeJuegoDelInscrito {
  hcp: number
  sinIndice: boolean
}

/** ¿Se muestra el HCP de juego? Match play neto en WHS (fuera de eso, `hcpDeJuegoDeLosInscritos` devuelve null). */
export function seMuestraHcpDeJuego(t: Pick<TorneoParaHcpDeJuego, 'modo_juego' | 'formato_juego' | 'format' | 'hcp_calc_mode'>): boolean {
  return matchConGolpes(t) && esModoHcpWhs(t.hcp_calc_mode)
}

/**
 * HCP de juego de cada inscrito, por su id. `null` = no aplica (`seMuestraHcpDeJuego`). Una lectura que falla LANZA
 * (los ratings con `lanzarSiFalla`): el panel no muestra un HCP aproximado en vez del que se juega.
 */
export async function hcpDeJuegoDeLosInscritos(
  supabase: SupabaseClient,
  torneo: TorneoParaHcpDeJuego,
  inscritos: readonly InscritoParaHcpDeJuego[],
): Promise<Map<string, HcpDeJuegoDelInscrito> | null> {
  if (!seMuestraHcpDeJuego(torneo)) return null
  if (inscritos.length === 0) return new Map()
  const ronda1 = resolveRoundPlayConfig(torneo, [], 1)
  const tees = await contextoTeesDelTorneo(supabase, ronda1.courseId, torneo.tees ?? null)
  const ronda = {
    // Una tarjeta que todavía no existe: sin id y fuera de match play, la lectura de hoyos no busca su tabla de SI
    // (solo mueve el SI, no el par). Todos los inscritos en una: el HCP de cada fila no depende de las otras.
    id: '',
    formato_juego: 'stroke_play' as const,
    modo_juego: modoDeJuego(torneo.modo_juego),
    recorridos: null,
    ...rondaDeLaTarjetaDelGrupo(torneo, ronda1),
    ronda_libre_jugadores: inscritos.map((p) => {
      // Match play no es un formato por equipos (`teamFormat` = false), y el índice es el que el inicio le completa.
      const fila = filaDeLaTarjetaDelInscrito(
        { ...p, user_id: p.user_id ?? null, handicap_at_registration: datoDeHandicapDelInscrito(p, torneo.hcp_calc_mode) },
        torneo.hcp_calc_mode,
        false,
        tees,
      )
      return { id: p.id, user_id: p.user_id ?? null, ...fila, handicap_de_inscripcion: fila.handicap_de_inscripcion ?? null }
    }),
  }
  const { finalParTotal } = await cargarHoyosDelScorer(supabase, ronda)
  // `indiceDeInscripcionPublico`: en WHS toda fila lleva el índice de la inscripción; no se lee ningún perfil.
  const { courseHcpMap, sinIndice } = await courseHandicapsDeRonda(supabase, ronda, finalParTotal, null, {
    indiceDeInscripcionPublico: true,
    lanzarSiFalla: true,
  })
  return new Map(inscritos.map((p) => [p.id, { hcp: courseHcpMap[p.id] + 0, sinIndice: sinIndice.has(p.id) }]))
}
