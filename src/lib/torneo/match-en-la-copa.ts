/**
 * El match de una tarjeta en la copa (LB-I, decisión de Juanjo 01-dic): en un torneo que se juega como copa
 * (`seJuegaComoCopa`), quien finaliza la tarjeta de un match cae en el en vivo de la copa con SU match abierto.
 * Fuente única del enlace (`?match=<id del grupo>`) para quien lo arma (los scorers) y quien lo lee (`CopaRyder`).
 *
 * El match se identifica con `tournament_groups.id`: es el `id` de cada `MatchEnVivo` (cada grupo es un match), así
 * que la copa lo encuentra sin traducir nada. Un id que no está en la copa se ignora.
 */

import { seJuegaComoCopa } from '@/golf/formats'

/** Nombre del parámetro de `/torneo/[slug]/en-vivo` que abre un match de la copa. */
export const PARAM_MATCH_DE_LA_COPA = 'match'

/** El en vivo del torneo con el match `grupoId` abierto. */
export function rutaDelMatchEnLaCopa(slug: string, grupoId: string): string {
  return `/torneo/${encodeURIComponent(slug)}/en-vivo?${PARAM_MATCH_DE_LA_COPA}=${encodeURIComponent(grupoId)}`
}

/**
 * Adónde va quien cierra la tarjeta: el match en la copa, o `null` = lo de siempre (el resultado de la ronda).
 *
 * `torneo`: el torneo de la tarjeta (`fetchTorneoDeLaTarjeta`). `null` = ronda libre suelta; `undefined` = no se sabe
 * (lectura fallida o copia local anterior): en ambos casos `null`, nunca se adivina una copa.
 *
 * `caminoRondaLibre` va en true por definición (la tarjeta ES la ronda libre de un grupo del torneo) y `netoVisible`
 * también: quien anota tiene sesión, y un match play publica el neto completo hasta al visor sin sesión (LB-5).
 */
export function destinoDeLaTarjetaEnLaCopa(
  torneo: { slug: string; grupoId?: string; formato?: string } | null | undefined,
): string | null {
  if (!torneo?.grupoId || !torneo.slug) return null
  if (!seJuegaComoCopa({ formato: torneo.formato, caminoRondaLibre: true, netoVisible: true })) return null
  return rutaDelMatchEnLaCopa(torneo.slug, torneo.grupoId)
}

/** Torneo de la tarjeta tal como lo sabe el scorer (`TorneoDeLaTarjetaEnElScorer`; `undefined` = no se sabe). */
type TorneoDeLaTarjetaParaElDestino = Parameters<typeof destinoDeLaTarjetaEnLaCopa>[0]

/**
 * Adónde lleva Finalizar (o la ronda cerrada en otro teléfono) al scorer de grupo: el match en la copa si la tarjeta
 * es de una copa; si no, el resultado de la ronda de siempre. `historialPendiente` (la tarjeta propia no entró al
 * historial): siempre la ronda terminada, el único lugar donde se reintenta («Guardar en mi historial»).
 */
export function resultadoAlCerrarLaTarjeta(
  codigo: string,
  torneo: TorneoDeLaTarjetaParaElDestino,
  { historialPendiente = false }: { historialPendiente?: boolean } = {},
): string {
  return (historialPendiente ? null : destinoDeLaTarjetaEnLaCopa(torneo)) ?? `/ronda-libre/${codigo}?finished=true`
}

/**
 * Adónde va quien abre el scorer de una ronda ya cerrada: su match en la copa, o la ronda (solo lectura).
 * `tarjetaPorGuardar` (`tengoTarjetaPorGuardar`): quien abre tiene su tarjeta fuera del historial → la ronda, donde
 * la guarda; la copa no lo ofrece.
 */
export function rondaCerradaDeLaTarjeta(
  codigo: string,
  torneo: TorneoDeLaTarjetaParaElDestino,
  { tarjetaPorGuardar = false }: { tarjetaPorGuardar?: boolean } = {},
): string {
  return (tarjetaPorGuardar ? null : destinoDeLaTarjetaEnLaCopa(torneo)) ?? `/ronda-libre/${codigo}`
}

/**
 * El match a abrir según el parámetro de la URL: su id si está en la copa; si no (vacío, repetido, de otro torneo,
 * de un match borrado), `null`, sin error.
 */
export function matchPedidoEnLaCopa(
  pedido: string | string[] | null | undefined,
  matches: ReadonlyArray<{ id: string }>,
): string | null {
  if (typeof pedido !== 'string' || pedido === '') return null
  return matches.some((m) => m.id === pedido) ? pedido : null
}
