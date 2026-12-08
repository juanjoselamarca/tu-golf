/**
 * El match de una tarjeta en la copa (LB-I, decisión de Juanjo 01-dic): en un torneo que se juega como copa
 * (`seJuegaComoCopa`), quien finaliza la tarjeta de un match cae en el en vivo de la copa con SU match abierto.
 * Fuente única del enlace (`?match=<id del grupo>`) para quien lo arma (los scorers) y quien lo lee (`CopaRyder`).
 *
 * El match se identifica con `tournament_groups.id`: es el `id` de cada `MatchEnVivo` (cada grupo es un match), así
 * que la copa lo encuentra sin traducir nada. Un id que no está en la copa se ignora.
 */

import { seJuegaComoCopa } from '@/golf/formats'
import { rutaEnVivoDelTorneo } from '@/golf/torneo/entrada-del-evento'

/** Nombre del parámetro de `/torneo/[slug]/en-vivo` que abre un match de la copa. */
export const PARAM_MATCH_DE_LA_COPA = 'match'

/**
 * Código de la tarjeta que quien mira acaba de cerrar. En una copa, «Ver la tarjeta» en el match abierto (salida a la
 * ronda: corregir, guardar en el historial); en el en vivo de un evento, además, dice que viene de finalizar (su
 * siguiente tarjeta o «Volver al evento», `siguientePasoDelAnotador`). Viaja SOLO en la URL de quien la anotó: la copa
 * no lleva códigos (la ve el visor sin sesión).
 */
export const PARAM_TARJETA_DEL_MATCH = 'tarjeta'

/** El en vivo del torneo con el match `grupoId` abierto (y, para quien la anotó, el código de su tarjeta). */
export function rutaDelMatchEnLaCopa(slug: string, grupoId: string, codigo?: string | null): string {
  const base = `/torneo/${encodeURIComponent(slug)}/en-vivo?${PARAM_MATCH_DE_LA_COPA}=${encodeURIComponent(grupoId)}`
  return codigo ? `${base}&${PARAM_TARJETA_DEL_MATCH}=${encodeURIComponent(codigo)}` : base
}

/** El código de tarjeta de la URL si tiene forma de código; si no, `null` (nunca se arma un enlace con basura). */
export function tarjetaPedidaDelMatch(valor: string | string[] | null | undefined): string | null {
  return typeof valor === 'string' && /^[A-Za-z0-9]{4,16}$/.test(valor) ? valor : null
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
  codigo?: string | null,
): string | null {
  if (!torneo?.grupoId || !torneo.slug) return null
  if (!seJuegaComoCopa({ formato: torneo.formato, caminoRondaLibre: true, netoVisible: true })) return null
  return rutaDelMatchEnLaCopa(torneo.slug, torneo.grupoId, codigo)
}

/** Torneo de la tarjeta tal como lo sabe el scorer (`TorneoDeLaTarjetaEnElScorer`; `undefined` = no se sabe). */
type TorneoDeLaTarjetaParaElDestino = Parameters<typeof destinoDeLaTarjetaEnLaCopa>[0]

/**
 * Adónde va quien cierra la tarjeta de un torneo: el match en la copa si es una copa; si es de otro torneo (el
 * Padre-Hijo), el en vivo del torneo, que sigue jugándose: la tabla de todos, no un «Resultado final» con su sola
 * pareja (con el código de la tarjeta: el en vivo le ofrece su siguiente tarjeta o volver al evento). `null` = la tarjeta no es de un torneo (o no se sabe): lo de siempre, el resultado de la ronda.
 */
export function destinoDeLaTarjetaDeTorneo(
  torneo: TorneoDeLaTarjetaParaElDestino,
  codigo?: string | null,
): string | null {
  const enLaCopa = destinoDeLaTarjetaEnLaCopa(torneo, codigo)
  if (enLaCopa || !torneo?.slug) return enLaCopa
  const enVivo = rutaEnVivoDelTorneo(torneo.slug)
  return codigo ? `${enVivo}?${PARAM_TARJETA_DEL_MATCH}=${encodeURIComponent(codigo)}` : enVivo
}

/**
 * Adónde lleva Finalizar (o la ronda cerrada en otro teléfono) al scorer de grupo: el en vivo del torneo (con su match
 * abierto si es una copa, `destinoDeLaTarjetaDeTorneo`); si no es de un torneo, el resultado de la ronda de siempre.
 * `historialPendiente` (la tarjeta propia no entró al historial): siempre la ronda terminada, el único lugar donde se
 * reintenta («Guardar en mi historial»).
 */
export function resultadoAlCerrarLaTarjeta(
  codigo: string,
  torneo: TorneoDeLaTarjetaParaElDestino,
  { historialPendiente = false }: { historialPendiente?: boolean } = {},
): string {
  return (historialPendiente ? null : destinoDeLaTarjetaDeTorneo(torneo, codigo)) ?? `/ronda-libre/${codigo}?finished=true`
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
  return (tarjetaPorGuardar ? null : destinoDeLaTarjetaEnLaCopa(torneo, codigo)) ?? `/ronda-libre/${codigo}`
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
