/**
 * src/golf/torneo/quien-anota.ts
 *
 * FUENTE ÚNICA del texto «quién anota la tarjeta de un grupo de torneo», como lo ve el organizador (la fila del panel y
 * la hoja «¿Quién anota?»). Sale de la tarjeta (`admin_mode` + `admin_user_id`), no del grupo. No confundir con
 * `quienAnota` de los equipos de club (la opción «uno / cada equipo» al crear la ronda).
 */

import { isTeamFormat } from '@/golf/formats'

export interface TarjetaParaQuienAnota {
  adminMode: boolean
  /** null con `adminMode`: el anotador ya no existe (cuenta borrada). */
  anotador: { userId: string; nombre: string | null } | null
  formatoJuego: string | null
}

/** Con anotador fijo y su cuenta borrada: nadie puede anotar hasta que el organizador elija otro. */
export const TEXTO_NADIE_ANOTA = 'Nadie anota: elige anotador'
/** Lo mismo, en una fila que trae al lado el botón «Elegir» (el texto no repite la orden que ya da el botón). */
export const TEXTO_SIN_ANOTADOR = 'Sin anotador'

/** ¿La tarjeta tiene anotador fijo pero su cuenta ya no existe? Nadie puede anotarla hasta que se elija otro. */
export function quedoSinAnotador(t: Pick<TarjetaParaQuienAnota, 'adminMode' | 'anotador'>): boolean {
  return t.adminMode && !t.anotador
}

/**
 * El texto de quién anota. Por equipos sin anotador fijo: null (entra quien creó la ronda; la fila no dice nada).
 * `userId`: el organizador que mira.
 */
export function textoDeQuienAnota(t: TarjetaParaQuienAnota, userId: string | null): string | null {
  if (quedoSinAnotador(t)) return TEXTO_NADIE_ANOTA
  if (t.adminMode && t.anotador) {
    return t.anotador.userId === userId ? 'Anotas tú' : `Anota ${t.anotador.nombre ?? 'otra persona'}`
  }
  return isTeamFormat(t.formatoJuego) ? null : 'Anota cada jugador'
}
