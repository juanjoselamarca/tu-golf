/**
 * src/lib/torneo/pantalla-de-la-salida.ts
 *
 * FUENTE ÚNICA de «estas tarjetas se anotan en UNA pantalla»: el anotador que tiene varias tarjetas de grupo en la misma
 * salida (`seAnotanJuntas`, `src/golf/torneo/salidas.ts`) las anota juntas, con un hoyo y una barra Anterior / Siguiente.
 * La usan el scorer (`useSalidaDelAnotador`, qué pantalla abre) y la portada del evento (un botón por pantalla).
 *
 * - `copa`: match play de una copa (Ryder): los matches de la salida (M3 + M4). Vale desde una tarjeta (la pantalla de
 *   la copa también trae su tablero y su cierre al match en la copa).
 * - `parejas`: bola compartida de un torneo (scramble del Padre-Hijo): las parejas de la salida. Solo con dos o más
 *   tarjetas: una pareja sola se anota en el scorer de siempre.
 */

import { isMatchPlayFormat, isSharedBallFormat } from '@/golf/formats'
import { seAnotanJuntas, type TarjetaDeLaSalida } from '@/golf/torneo/salidas'
import { destinoDeLaTarjetaEnLaCopa } from './match-en-la-copa'

export type TipoDeSalida = 'copa' | 'parejas'

/** ¿El formato de la tarjeta puede ir en la pantalla de la salida? Sin esto no vale la pena leer su torneo. */
export function formatoConPantallaDeSalida(formatoDeLaRonda: string | null | undefined): boolean {
  return isMatchPlayFormat(formatoDeLaRonda) || isSharedBallFormat(formatoDeLaRonda)
}

/**
 * Qué pantalla de salida le corresponde a una tarjeta de grupo, o null (el scorer de siempre).
 * `torneo`: el torneo de la tarjeta (`fetchTorneoDeLaTarjeta`); null/undefined = ronda libre suelta o no se sabe.
 */
export function tipoDeSalidaDeLaTarjeta(
  formatoDeLaRonda: string | null | undefined,
  torneo: Parameters<typeof destinoDeLaTarjetaEnLaCopa>[0],
): TipoDeSalida | null {
  if (!torneo?.slug) return null
  if (isMatchPlayFormat(formatoDeLaRonda)) return destinoDeLaTarjetaEnLaCopa(torneo) ? 'copa' : null
  if (isSharedBallFormat(formatoDeLaRonda)) return 'parejas'
  return null
}

/** ¿Con `cuantas` tarjetas del anotador en la salida se abre la pantalla de la salida? */
export function abreLaPantallaDeLaSalida(tipo: TipoDeSalida | null, cuantas: number): boolean {
  if (tipo === 'copa') return cuantas >= 1
  if (tipo === 'parejas') return cuantas >= 2
  return false
}

/** Lo que `pantallasDeLasTarjetas` necesita de cada tarjeta que anota (`TarjetaQueAnoto` lo trae). */
export interface TarjetaConSalida {
  torneo: { slug: string } | null
  salida?: (TarjetaDeLaSalida & {
    formatoDeLaRonda: string | null
    grupoId: string
    orden: number | null
    formatoDelTorneo: string | null
  }) | null
}

/** El tipo de pantalla de la tarjeta, con la misma regla que el scorer (`useSalidaDelAnotador`). */
function tipoDe(t: TarjetaConSalida): TipoDeSalida | null {
  if (!t.torneo || !t.salida || !formatoConPantallaDeSalida(t.salida.formatoDeLaRonda)) return null
  return tipoDeSalidaDeLaTarjeta(t.salida.formatoDeLaRonda, { slug: t.torneo.slug, grupoId: t.salida.grupoId, formato: t.salida.formatoDelTorneo ?? undefined })
}

/** Orden de salida (`sort_order`, después el id del grupo), el mismo de `fetchTarjetasDeMiSalida`. */
function porOrdenDeSalida(a: TarjetaConSalida, b: TarjetaConSalida): number {
  const oa = a.salida?.orden ?? Number.POSITIVE_INFINITY, ob = b.salida?.orden ?? Number.POSITIVE_INFINITY
  if (oa !== ob) return oa < ob ? -1 : 1
  const ga = a.salida?.grupoId ?? '', gb = b.salida?.grupoId ?? ''
  return ga < gb ? -1 : ga > gb ? 1 : 0
}

/**
 * Las tarjetas que anota alguien, agrupadas en las pantallas que abriría el scorer: un grupo por pantalla de salida
 * (mismo torneo, mismo tipo, `seAnotanJuntas`, y `abreLaPantallaDeLaSalida`), cada uno en orden de salida; el resto
 * va de a una. Los grupos respetan el orden de la lista (donde aparece su primera tarjeta). La portada del evento
 * muestra un botón por grupo, que abre la primera.
 */
export function pantallasDeLasTarjetas<T extends TarjetaConSalida>(tarjetas: readonly T[]): T[][] {
  const grupos: Array<{ tipo: TipoDeSalida | null; tarjetas: T[] }> = []
  for (const t of tarjetas) {
    const tipo = tipoDe(t)
    const junto = tipo == null ? undefined : grupos.find((g) => {
      const primera = g.tarjetas[0]
      return g.tipo === tipo && primera.torneo?.slug === t.torneo?.slug && seAnotanJuntas(primera.salida!, t.salida!)
    })
    if (junto) junto.tarjetas.push(t)
    else grupos.push({ tipo, tarjetas: [t] })
  }
  return grupos.flatMap((g) => (
    g.tarjetas.length > 1 && abreLaPantallaDeLaSalida(g.tipo, g.tarjetas.length)
      ? [[...g.tarjetas].sort(porOrdenDeSalida)]
      : g.tarjetas.map((t) => [t])
  ))
}
