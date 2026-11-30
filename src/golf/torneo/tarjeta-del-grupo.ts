/**
 * src/golf/torneo/tarjeta-del-grupo.ts
 *
 * Lo que la tarjeta compartida de un grupo de torneo (`rondas_libres`) hereda del grupo y del torneo al iniciar,
 * fuera del formato (`formatoDeLaTarjetaDelGrupo`) y del hándicap de cada fila (`filaDeHandicapDeTorneo`).
 * FUENTE ÚNICA para `materializeGroupScorecard`; la usará también «Cambiar anotador» del panel por etapas.
 */

/** Hoyos por los que puede salir un torneo (`tournaments_hoyo_inicio_check`). */
export const HOYOS_DE_SALIDA_DEL_TORNEO = [1, 10] as const
export type HoyoDeSalidaDelTorneo = (typeof HOYOS_DE_SALIDA_DEL_TORNEO)[number]

/** El hoyo de salida del torneo. Un torneo leído sin la columna (o con un valor fuera del CHECK) sale por el 1. */
export function hoyoDeSalidaDelTorneo(hoyoInicio: unknown): HoyoDeSalidaDelTorneo {
  return hoyoInicio === 10 ? 10 : 1
}

/**
 * Quién anota la tarjeta. Con anotador, `admin_mode` y `admin_user_id`: es la regla de `anotaLaRonda`
 * (`@/golf/ronda-libre/permisos`) para anotar por todos, y `puede_anotar_ronda` en SQL lo deja escribir aunque no
 * juegue en ese grupo (el anotador de una salida de dos parejas o de dos matches anota las dos tarjetas).
 * Sin anotador, como siempre: cada jugador anota su fila.
 */
export function anotacionDeLaTarjeta(anotadorUserId: string | null | undefined): {
  admin_mode: boolean
  admin_user_id: string | null
} {
  return anotadorUserId ? { admin_mode: true, admin_user_id: anotadorUserId } : { admin_mode: false, admin_user_id: null }
}
