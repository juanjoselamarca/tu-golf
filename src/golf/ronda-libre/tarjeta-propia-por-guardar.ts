// src/golf/ronda-libre/tarjeta-propia-por-guardar.ts
//
// ¿Qué tarjeta propia se ofrece para guardar en el historial? Fuente única (Fable LB-I v2 P2-2) de la ronda terminada
// («Guardar en mi historial», `useGuardarEnMiHistorial`) y del scorer al decidir si una tarjeta de copa cerrada va a la
// copa o a la ronda (`tengoTarjetaPorGuardar`, `src/lib/data/ronda-libre-finalizar.ts`). Golf puro: sin lecturas.

import { isSharedBallFormat } from '@/golf/formats'
import { CONCEDE } from '@/golf/formats/match-play'
import { tarjetaVaAlHistorial } from '@/golf/formats/skins/clave'
import { equipoQueJuega, vaSoloPorEstructura } from './equipos-de-club'

type GolpesDeTarjeta = Record<string, unknown> | null | undefined

/** Lo que el predicado lee de una ronda: el formato y las tarjetas (con sus golpes). */
export interface RondaParaElHistorial {
  formato_juego?: string | null
  ronda_libre_jugadores: ReadonlyArray<{ id: string; user_id?: string | null; scores?: GolpesDeTarjeta }>
}

/** Lo que el predicado lee de un equipo: sus miembros, si es de club y (bola compartida) los golpes del equipo. */
export type EquipoParaElHistorial = Parameters<typeof vaSoloPorEstructura>[0][number] & { id?: string; scores?: GolpesDeTarjeta }

const conGolpes = (g: GolpesDeTarjeta) => Object.values(g ?? {}).some(v => typeof v === 'number' && v >= 1)
const conConcesion = (g: GolpesDeTarjeta) => Object.values(g ?? {}).some(v => v === CONCEDE)

/**
 * LA tarjeta propia que se ofrece para guardar, o null. Se ofrece si: hay sesión y tarjeta propia, el formato va al
 * historial (skins no), no va solo por estructura (equipo de club) y la tarjeta tiene algo que guardar: golpes (los del
 * equipo en bola compartida) o, en match play, un hoyo concedido de cualquiera de los dos. El guardado estima esos hoyos
 * (`tarjetaParaHistorial`: concedidos y ganados sin terminar), así que una tarjeta sin golpes propios pero con hoyos
 * dados también se guarda. Ante la duda se ofrece: el guardado dice `sin_hoyos` si de verdad no hay nada.
 */
export function tarjetaPropiaParaElHistorial(
  ronda: RondaParaElHistorial,
  userId: string | null | undefined,
  equipos: readonly EquipoParaElHistorial[],
): string | null {
  if (!userId || !tarjetaVaAlHistorial(ronda.formato_juego ?? null)) return null
  const mia = ronda.ronda_libre_jugadores.find(j => j.user_id === userId)
  if (!mia || vaSoloPorEstructura(equipos, mia.id)) return null
  if (isSharedBallFormat(ronda.formato_juego ?? null)) return conGolpes(equipoQueJuega(equipos, mia.id)?.scores) ? mia.id : null
  if (conGolpes(mia.scores)) return mia.id
  if (ronda.formato_juego === 'match_play' && ronda.ronda_libre_jugadores.some(j => conConcesion(j.scores))) return mia.id
  return null
}

/** Golpes en pantalla encima de los guardados, hoyo por hoyo: lo que no se ve en pantalla queda como estaba. */
function encima(guardados: GolpesDeTarjeta, enPantalla: Readonly<Record<number, number>> | GolpesDeTarjeta): Record<string, unknown> {
  return { ...(guardados ?? {}), ...(enPantalla ?? {}) }
}

/**
 * La ronda con los golpes que el scorer tiene EN PANTALLA (`scores` por jugador) encima de los de la carga: lo que se
 * decide al cerrar se decide con lo anotado, no con la ronda tal como llegó (Fable LB-I v2 P2-1).
 */
export function rondaConGolpesEnPantalla<R extends RondaParaElHistorial>(
  ronda: R,
  scores: Readonly<Record<string, Readonly<Record<number, number>> | undefined>>,
): R {
  return {
    ...ronda,
    ronda_libre_jugadores: ronda.ronda_libre_jugadores.map(j => (scores[j.id] ? { ...j, scores: encima(j.scores, scores[j.id]) } : j)),
  }
}

/** Los equipos leídos con los golpes en pantalla encima (misma regla que `rondaConGolpesEnPantalla`, por equipo). */
export function equiposConGolpesEnPantalla<E extends EquipoParaElHistorial>(
  leidos: readonly E[],
  enPantalla: readonly EquipoParaElHistorial[],
): E[] {
  return leidos.map(e => {
    const visto = e.id ? enPantalla.find(p => p.id === e.id) : undefined
    return visto?.scores ? { ...e, scores: encima(e.scores, visto.scores) } : e
  })
}
