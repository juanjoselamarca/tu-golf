import { FORMAT_META, type FormatoJuego } from '@/golf/core/rules'
import { LIMITES_JUEGO } from '@/golf/formats/personalizado'
import { LIMITES_SKINS } from '@/golf/formats/skins'
import { jugadoresMinimos, maxRivales } from '@/golf/ronda-libre/plantilla-de-jugadores'
import { TITULO_SKINS } from '../skins/catalogo'
import { TITULO_TIMBA, rotuloDeJugadores } from '../timba/catalogo'

/** Lo que se elige en «Juego»: un formato del motor o uno de los juegos (Timba libre, Skins), que van sobre stroke play. */
export type EleccionDeJuego = FormatoJuego | 'timba' | 'skins'

/** A la vista siempre: lo que juega casi todo el mundo. */
export const JUEGOS_A_LA_VISTA: readonly FormatoJuego[] = ['stroke_play', 'match_play', 'scramble']
/** Detrás de «Más»: el resto de los formatos y los juegos. */
export const JUEGOS_EN_MAS: readonly EleccionDeJuego[] = ['stableford', 'best_ball', 'foursome', 'timba', 'skins']

export function nombreDelJuego(e: EleccionDeJuego): string {
  if (e === 'timba') return TITULO_TIMBA
  if (e === 'skins') return TITULO_SKINS
  return FORMAT_META[e].label
}

/** «1 a 4 jugadores» (o «1 a 4 jug.»): cuántos lo juegan, con los límites de su validador. */
export function jugadoresDelJuego(e: EleccionDeJuego, corto = false): string {
  if (e === 'timba') return rotuloDeJugadores(LIMITES_JUEGO.jugadores.min, LIMITES_JUEGO.jugadores.max, corto)
  if (e === 'skins') return rotuloDeJugadores(LIMITES_SKINS.jugadores.min, maxRivales('stroke_play') + 1, corto)
  return rotuloDeJugadores(jugadoresMinimos(e), maxRivales(e) + 1, corto)
}
