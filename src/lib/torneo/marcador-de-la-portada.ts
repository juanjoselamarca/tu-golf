// Lo que dice el marcador de la copa en la tarjeta de la portada del evento (variante B, Juanjo 10-dic): las dos tiras con
// los puntos ganados y, debajo, el titular de prod (`titularDeLaCopa`) solo cuando dice algo propio. Sin «N puntos por
// jugar · gana con N»: no aportaba (Juanjo 10-dic). Puro: lo prueba marcador-de-la-portada.test.ts.

import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { puntosDeCopa, titularDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/copa-texto'

export interface LineasDelMarcadorDeLaPortada {
  /** Puntos ya ganados de cada lado (los de las tiras). */
  puntos: Record<LadoDeCopa, string>
  /** Copa decidida: quién la ganó (o empate) y el titular de prod. null mientras se juega. */
  decidida: { ganador: LadoDeCopa | 'empate'; titular: string } | null
  /** Titular de prod cuando no repite la línea de puntos (copa virtual, matches por resolver). */
  titular: string | null
}

/** `final`: el torneo terminó. Si la copa no quedó decidida no quedan puntos «por jugar»: se dice qué falta
 *  (el titular de prod cuando lo nombra; si no, cuántos matches no terminaron). */
export function lineasDelMarcadorDeLaPortada(copa: CopaEnVivo, { final = false }: { final?: boolean } = {}): LineasDelMarcadorDeLaPortada | null {
  const { lados, marcador } = copa
  if (!lados || !marcador) return null
  const puntos = { A: puntosDeCopa(marcador.oficial.A), B: puntosDeCopa(marcador.oficial.B) }
  const titular = titularDeLaCopa(copa)
  if (marcador.decidida && titular) return { puntos, decidida: { ganador: marcador.decidida, titular }, titular: null }
  // En juego, el titular de prod es «Gana el primero en llegar a N» o los puntos en juego: lo dice ya la línea de abajo.
  const porResolver = marcador.enJuego === 0 && marcador.sinEmpezar === 0 && marcador.sinTerminar > 0
  const propio = marcador.virtual != null || porResolver ? titular : null
  if (final) return { puntos, decidida: null, titular: propio ?? copaSinDefinir(marcador) }
  return { puntos, decidida: null, titular: propio }
}

/** «Copa sin definir · faltan 2 matches»: torneo terminado con matches sin terminar ni adjudicar. */
function copaSinDefinir(m: NonNullable<CopaEnVivo['marcador']>): string {
  const faltan = m.porCerrar + m.enJuego + m.sinEmpezar + m.sinTerminar
  return faltan > 0 ? `Copa sin definir · ${faltan === 1 ? 'falta 1 match' : `faltan ${faltan} matches`}` : 'Copa sin definir'
}
