/**
 * src/golf/torneo/estado-de-la-salida.ts
 *
 * Cómo va cada tarjeta y cada salida de un torneo en juego, para la «torre de control» del organizador (pestaña En
 * juego del panel). FUENTE ÚNICA de:
 *   - los umbrales de alerta: `MINUTOS_SIN_ANOTAR` (una tarjeta que ya partió sin un hoyo nuevo hace tanto rato) y
 *     `MINUTOS_PARA_PARTIR` (una tarjeta sin ningún hoyo tanto rato después de su hora de salida);
 *   - cuándo una tarjeta de grupo ya terminó (`tarjetaTerminada`);
 *   - el estado de cada tarjeta (`estadoDeLaTarjeta`; «Falta finalizar» = jugada entera sin cerrar: el punto de la copa
 *     o el resultado recién es oficial al cerrarla), el de la salida (`estadoDeLaSalida`: manda la más atrasada) y
 *     su texto (`textoDelEstadoDeLaSalida`).
 *
 * Puro: sin Supabase ni React. Las horas llegan en ms y «ahora» es el reloj del SERVIDOR (la ruta que lee la actividad
 * lo manda): un teléfono con la hora corrida no inventa ni esconde una alerta.
 */

/** Minutos sin un hoyo nuevo desde los que una tarjeta que ya partió queda «Sin anotar» (decisión de producto, 04-dic-2026). */
export const MINUTOS_SIN_ANOTAR = 20

/**
 * Minutos desde su hora de salida desde los que una tarjeta sin ningún hoyo anotado pasa de «Sin partir» (neutro) a
 * alerta (decisión de producto, 04-dic-2026: antes de eso es normal, la salida se atrasa o el primer hoyo es largo).
 */
export const MINUTOS_PARA_PARTIR = 35

const MS_POR_MINUTO = 60_000

/** Una tarjeta de grupo de la salida (en el Ryder salen 2 matches juntos: 2 tarjetas). */
export interface TarjetaDeLaSalidaEnJuego {
  /** Terminó de jugarse o ya se cerró (`tarjetaTerminada`). */
  terminada: boolean
  /**
   * ¿Ya se finalizó (la ronda de la tarjeta está cerrada)? Terminada de jugar sin cerrar = «Falta finalizar»: el punto
   * de la copa o el resultado de la pareja recién cuenta al cerrarla, y sin eso «Cerrar torneo» nunca aparece.
   */
  cerrada: boolean
  /** Hoyos de la ronda con algo anotado (`hoyosAnotados`). */
  hoyosJugados: number
  /**
   * ¿Ya partió (algún hoyo anotado en cualquier fila)? En individual `hoyosJugados` es el del más atrasado y puede ser
   * 0 con la tarjeta en juego. Sin el dato: partió si tiene hoyos.
   */
  partio?: boolean
  /** Última vez que se guardó algo en la tarjeta (ms, reloj del servidor); null = no se sabe. */
  ultimaAnotacionMs: number | null
  /** Su hora de salida (ms); null = sin hora. */
  salidaMs: number | null
}

/** El estado de una tarjeta, y el de la salida (el de su tarjeta más atrasada). */
export type EstadoDeLaSalida =
  | { tipo: 'terminada' }
  /** Jugada entera (o match decidido) pero sin finalizar: el comité tiene que cerrarla o hacer que la cierren. */
  | { tipo: 'falta_finalizar' }
  /**
   * Ningún hoyo anotado. `minutos` = cuánto pasó desde su hora de salida, SOLO cuando ya es alerta
   * (≥ `MINUTOS_PARA_PARTIR`); null = neutro (todavía en el margen, o sin hora de salida).
   */
  | { tipo: 'sin_partir'; minutos: number | null }
  | { tipo: 'en_curso'; tras: number }
  /** Ya partió y no anota un hoyo nuevo hace `minutos` (≥ `MINUTOS_SIN_ANOTAR`). */
  | { tipo: 'sin_anotar'; tras: number; minutos: number }

/**
 * ¿La tarjeta ya terminó? Cerrada, con todos sus hoyos anotados, o con el match decidido antes del último hoyo (un 4&3
 * no juega los hoyos que quedan: sin esto quedaría «Sin anotar» para siempre).
 */
export function tarjetaTerminada(t: { cerrada: boolean; hoyosJugados: number; totalHoyos: number; matchDecidido?: boolean }): boolean {
  return t.cerrada || t.matchDecidido === true || (t.totalHoyos > 0 && t.hoyosJugados >= t.totalHoyos)
}

function minutosDesde(desdeMs: number | null, ahoraMs: number): number | null {
  if (desdeMs == null || !Number.isFinite(desdeMs) || !Number.isFinite(ahoraMs)) return null
  return Math.max(0, Math.floor((ahoraMs - desdeMs) / MS_POR_MINUTO))
}

/**
 * El estado de UNA tarjeta:
 *   - terminada y cerrada → «Terminada»; terminada de jugar sin cerrar → «Falta finalizar»;
 *   - sin ningún hoyo en ninguna fila → «Sin partir»; alerta solo si su hora de salida pasó hace `MINUTOS_PARA_PARTIR` o más (sin
 *     hora de salida, nunca: lo último guardado de una tarjeta sin hoyos es cuando se armó, no cuando salió);
 *   - con hoyos → «tras N»; alerta «Sin anotar» si lo último guardado fue hace `MINUTOS_SIN_ANOTAR` o más (sin esa
 *     hora, no se inventa la alerta).
 */
export function estadoDeLaTarjeta(t: TarjetaDeLaSalidaEnJuego, ahoraMs: number): EstadoDeLaSalida {
  if (t.terminada) return t.cerrada ? { tipo: 'terminada' } : { tipo: 'falta_finalizar' }
  if (!(t.partio ?? t.hoyosJugados > 0)) {
    const minutos = minutosDesde(t.salidaMs, ahoraMs)
    return { tipo: 'sin_partir', minutos: minutos != null && minutos >= MINUTOS_PARA_PARTIR ? minutos : null }
  }
  const minutos = minutosDesde(t.ultimaAnotacionMs, ahoraMs)
  if (minutos != null && minutos >= MINUTOS_SIN_ANOTAR) return { tipo: 'sin_anotar', tras: t.hoyosJugados, minutos }
  return { tipo: 'en_curso', tras: t.hoyosJugados }
}

/** ¿Pide que el comité actúe (cambiar el anotador o anotar)? «Sin anotar» y «Sin partir · N min». */
export function enAlerta(e: EstadoDeLaSalida): e is Extract<EstadoDeLaSalida, { tipo: 'sin_anotar' | 'sin_partir' }> & { minutos: number } {
  return e.tipo === 'sin_anotar' || (e.tipo === 'sin_partir' && e.minutos != null)
}

/** El mismo estado sin la alerta (cuando falta un dato para afirmarla, p. ej. si el match ya se decidió). */
export function sinAlerta(e: EstadoDeLaSalida): EstadoDeLaSalida {
  if (e.tipo === 'sin_anotar') return { tipo: 'en_curso', tras: e.tras }
  if (e.tipo === 'sin_partir') return { tipo: 'sin_partir', minutos: null }
  return e
}

/**
 * El estado de la salida: manda su tarjeta MÁS ATRASADA (un anotador activo no tapa a uno caído en la misma salida).
 *   - sin tarjetas → «Sin partir» (nunca «Terminada»); todas terminadas → «Terminada» (una terminada no cuenta más);
 *   - alguna en alerta → la alerta con más minutos;
 *   - alguna sin finalizar → «Falta finalizar» (pide que el comité actúe, como una alerta sin reloj);
 *   - alguna en curso → «tras N» con la que menos hoyos lleva;
 *   - si no, «Sin partir».
 */
export function estadoDeLaSalida(estados: readonly EstadoDeLaSalida[]): EstadoDeLaSalida {
  const abiertos = estados.filter((e) => e.tipo !== 'terminada')
  if (estados.length > 0 && abiertos.length === 0) return { tipo: 'terminada' }
  let alerta: (EstadoDeLaSalida & { minutos: number }) | null = null
  for (const e of abiertos) if (enAlerta(e) && (alerta == null || e.minutos > alerta.minutos)) alerta = e
  if (alerta) return alerta
  if (abiertos.some((e) => e.tipo === 'falta_finalizar')) return { tipo: 'falta_finalizar' }
  let enCurso: Extract<EstadoDeLaSalida, { tipo: 'en_curso' }> | null = null
  for (const e of abiertos) if (e.tipo === 'en_curso' && (enCurso == null || e.tras < enCurso.tras)) enCurso = e
  return enCurso ?? { tipo: 'sin_partir', minutos: null }
}

/** «Terminada», «Falta finalizar», «Sin partir», «Sin partir · 40 min», «tras 6», «Sin anotar · 25 min» (más de una hora: «1 h 5 min»). */
export function textoDelEstadoDeLaSalida(e: EstadoDeLaSalida): string {
  switch (e.tipo) {
    case 'terminada': return 'Terminada'
    case 'falta_finalizar': return 'Falta finalizar'
    case 'sin_partir': return e.minutos == null ? 'Sin partir' : `Sin partir · ${textoDeMinutos(e.minutos)}`
    case 'en_curso': return `tras ${e.tras}`
    case 'sin_anotar': return `Sin anotar · ${textoDeMinutos(e.minutos)}`
  }
}

function textoDeMinutos(minutos: number): string {
  if (minutos < 60) return `${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
