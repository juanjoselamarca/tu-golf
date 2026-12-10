// hooks/hcpDeJuegoDelMatch.ts
//
// El HCP con que juega cada inscrito su match, para la tarjeta del match en la pestaña Grupos (inbox Juanjo 10-dic
// e9ac46ab: «no muestra el handicap con que jugará cada jugador su match para saber quién le dará palo a quién»).
// Solo en match play NETO (en gross nadie recibe golpes). El número es `hcpDeJuegoDelInscrito` (el gate del scorer en
// la escala visible: en una copa de 9, el del nueve que se juega); nada se calcula acá.

import { isMatchPlayFormat, resolveFormatoJuego } from '@/golf/formats'
import { modoDeJuego } from '@/golf/core/rules'
import {
  datoDeHandicapDelInscrito,
  hcpDeJuegoDelInscrito,
  type CatalogoDeHoyos,
  type TorneoParaHcpDeJuego,
} from '@/golf/core/hcp-visible-del-inscrito'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { Player, Tournament } from '../types'

/** HCP de juego por id de inscrito (`null` = sin dato o sin cancha: no se muestra un número inventado). */
export function hcpDeJuegoPorInscrito(
  players: readonly Player[],
  torneo: TorneoParaHcpDeJuego,
  courseTees: CourseTeeRow[],
  catalogo: CatalogoDeHoyos,
): Map<string, number | null> {
  return new Map(players.map((p) => {
    const inscrito = {
      tee_id: p.tee_id ?? null,
      genero: p.genero ?? null,
      categories: p.categories ? { default_tee_color: p.categories.default_tee_color ?? null, gender: p.categories.gender ?? null } : null,
    }
    return [p.id, hcpDeJuegoDelInscrito(datoDeHandicapDelInscrito(p, torneo.hcp_calc_mode), inscrito, torneo, courseTees, catalogo)]
  }))
}

/** ¿La tarjeta del match muestra HCP y golpes? Match play neto. */
export function matchConGolpes(tournament: Pick<Tournament, 'format' | 'formato_juego' | 'modo_juego'>): boolean {
  return isMatchPlayFormat(resolveFormatoJuego(tournament)) && modoDeJuego(tournament.modo_juego) === 'neto'
}

/** `null` = no aplica (no es match play neto) o los tees aún no se leyeron (antes no hay número que mostrar). */
export function hcpDeJuegoDelMatch({ tournament, torneoHcp, players, tees: { courseTees, catalogo, cargados } }: {
  tournament: Tournament
  torneoHcp: Omit<TorneoParaHcpDeJuego, 'hcp_calc_mode' | 'hcp_pct' | 'modo_juego' | 'formato_juego' | 'format'>
  players: readonly Player[]
  /** Lo de `useTees`: sin los tees leídos no hay número que mostrar. */
  tees: { courseTees: CourseTeeRow[]; catalogo: CatalogoDeHoyos; cargados: boolean }
}): ((playerId: string) => number | null) | null {
  if (!matchConGolpes(tournament) || !cargados) return null
  // Sin memo: son unas decenas de inscritos y `torneoHcp` se arma en cada render del panel (un memo no ahorraría nada).
  const torneo: TorneoParaHcpDeJuego = {
    ...torneoHcp,
    hcp_calc_mode: tournament.hcp_calc_mode ?? null,
    hcp_pct: tournament.hcp_pct,
    modo_juego: tournament.modo_juego,
    formato_juego: tournament.formato_juego,
    format: tournament.format,
  }
  const mapa = hcpDeJuegoPorInscrito(players, torneo, courseTees, catalogo)
  return (id) => mapa.get(id) ?? null
}
