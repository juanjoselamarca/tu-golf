/**
 * src/golf/torneo/estado-de-la-salida.ts
 *
 * Cómo va cada salida de un torneo en juego, para la «torre de control» del organizador (pestaña En juego del panel).
 * FUENTE ÚNICA de:
 *   - el umbral «Sin anotar» (`MINUTOS_SIN_ANOTAR`): una salida en curso sin un hoyo nuevo hace tanto rato se marca en
 *     rojo para que el comité cambie el anotador o anote él;
 *   - cuándo una tarjeta de grupo ya terminó (`tarjetaTerminada`);
 *   - el estado de la salida (`estadoDeLaSalida`) y su texto (`textoDelEstadoDeLaSalida`).
 *
 * Puro: sin Supabase ni React. Las horas llegan en ms y «ahora» es el reloj del SERVIDOR (la ruta que lee la actividad
 * lo manda): un teléfono con la hora corrida no inventa ni esconde una alerta.
 */

/** Minutos sin un hoyo nuevo desde los que una salida en curso queda «Sin anotar» (decisión de producto, 04-dic-2026). */
export const MINUTOS_SIN_ANOTAR = 20

const MS_POR_MINUTO = 60_000

/** Una tarjeta de grupo de la salida (en el Ryder salen 2 matches juntos: 2 tarjetas). */
export interface TarjetaDeLaSalidaEnJuego {
  terminada: boolean
  /** Hoyos de la ronda con algo anotado (`hoyosAnotados`). */
  hoyosJugados: number
  /** Última vez que se guardó algo en la tarjeta (ms, reloj del servidor); null = no se sabe. */
  ultimaAnotacionMs: number | null
}

export type EstadoDeLaSalida =
  | { tipo: 'terminada' }
  /** Ningún hoyo anotado y todavía dentro del margen desde su hora de salida (o sin datos para alertar). */
  | { tipo: 'por_salir' }
  | { tipo: 'en_curso'; tras: number }
  /** En curso y sin un hoyo nuevo hace `minutos` (≥ `MINUTOS_SIN_ANOTAR`). */
  | { tipo: 'sin_anotar'; tras: number; minutos: number }

/**
 * ¿La tarjeta ya terminó? Cerrada, con todos sus hoyos anotados, o con el match decidido antes del último hoyo (un 4&3
 * no juega los hoyos que quedan: sin esto quedaría «Sin anotar» para siempre).
 */
export function tarjetaTerminada(t: { cerrada: boolean; hoyosJugados: number; totalHoyos: number; matchDecidido?: boolean }): boolean {
  return t.cerrada || t.matchDecidido === true || (t.totalHoyos > 0 && t.hoyosJugados >= t.totalHoyos)
}

/**
 * El estado de una salida. `salidaMs`: su hora de salida (null = sin hora). Reglas:
 *   - todas sus tarjetas terminadas → «Terminada» (una salida sin tarjetas no está terminada: «Por salir»);
 *   - sin ningún hoyo anotado, el reloj corre desde la hora de salida (sin hora, desde lo último guardado): pasados
 *     `MINUTOS_SIN_ANOTAR` es «Sin anotar» (salió y nadie anota); antes, «Por salir»;
 *   - con hoyos, el reloj corre desde lo último guardado en sus tarjetas abiertas (una terminada no cuenta: su match
 *     pudo cerrarse hace rato).
 * `tras` = los hoyos de la tarjeta abierta que más lleva (salen juntas: van en el mismo hoyo).
 */
export function estadoDeLaSalida(
  tarjetas: readonly TarjetaDeLaSalidaEnJuego[],
  salidaMs: number | null,
  ahoraMs: number,
): EstadoDeLaSalida {
  if (tarjetas.length === 0) return { tipo: 'por_salir' }
  const abiertas = tarjetas.filter((t) => !t.terminada)
  if (abiertas.length === 0) return { tipo: 'terminada' }
  const tras = Math.max(...abiertas.map((t) => t.hoyosJugados))
  const ultimas = abiertas.map((t) => t.ultimaAnotacionMs).filter((m): m is number => m != null && Number.isFinite(m))
  const ultima = ultimas.length > 0 ? Math.max(...ultimas) : null
  const desde = tras === 0 ? (salidaMs ?? ultima) : ultima
  const minutos = desde == null || !Number.isFinite(ahoraMs) ? null : Math.max(0, Math.floor((ahoraMs - desde) / MS_POR_MINUTO))
  if (minutos != null && minutos >= MINUTOS_SIN_ANOTAR) return { tipo: 'sin_anotar', tras, minutos }
  return tras === 0 ? { tipo: 'por_salir' } : { tipo: 'en_curso', tras }
}

/** «Terminada», «Por salir», «tras 6», «Sin anotar · 25 min» (más de una hora: «Sin anotar · 1 h 5 min»). */
export function textoDelEstadoDeLaSalida(e: EstadoDeLaSalida): string {
  switch (e.tipo) {
    case 'terminada': return 'Terminada'
    case 'por_salir': return 'Por salir'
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
