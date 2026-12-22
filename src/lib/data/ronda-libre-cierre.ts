// src/lib/data/ronda-libre-cierre.ts
//
// Descartar una ronda libre y los errcodes de los RPCs de ronda libre.
// Única puerta: el RPC `descartar_ronda_libre` (migración 20260929b), que
// decide quién puede hacerlo. Finalizar vive en `ronda-libre-scores.ts`
// (`finalizarRondaLibre`), junto al push a los seguidores.
// Nunca UPDATE/DELETE directo desde el cliente: con RLS, una fila que no te
// pertenece devuelve 0 filas SIN error, y la UI decía "listo" sin que nada
// pasara (o, antes del 29-sep-2026, pasaba por el hueco de las policies
// permisivas).

import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_GUARDADO_MS } from '@/lib/red/plazos'

/** Errcodes de los RPCs de ronda libre (ver migración 20260929b). */
export const RONDA_ERRCODE = {
  NOT_FOUND: 'P0001',
  FINALIZED: 'P0002',
  FORBIDDEN: 'P0003',
  INVALID_DELTA: 'P0004',
  /** `finalizar_ronda_libre` (migración 20261207100000): el organizador usó tardíos después del sello pintado. */
  TARDIOS_USADOS: 'P0005',
} as const

/**
 * ¿El cierre no salió porque el organizador usó hoyos que llegaron tarde que esta pantalla no muestra? La ronda sigue
 * en curso: se repinta y se vuelve a finalizar con la tarjeta al día.
 */
export function esRechazoPorTardiosUsados(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === RONDA_ERRCODE.TARDIOS_USADOS
}

/**
 * DETAIL del P0003 que `upsert_ronda_libre_scores` da para la ronda demo (migración
 * 20261020190000_orden_guardados_ronda_libre.sql): es de permiso, no de sesión.
 */
export const RONDA_DEMO_DETAIL = 'ronda demo'

/**
 * DETAIL del P0003 de `terminar_equipo_de_ronda` y `reabrir_equipo_de_ronda` cuando `auth.uid()` es NULL (migración
 * 20261127150000_terminar_equipo_de_ronda): la sesión se cerró, no es un cambio de anotador. Anon (sin EXECUTE) da 42501.
 */
export const RONDA_SIN_SESION_DETAIL = 'sin sesión'

/**
 * DETAIL del P0003 de `upsert_ronda_equipos_scores` cuando el equipo (de club, ronda sin `admin_mode`) tiene anotador
 * y quien escribe no es él, aunque sea el creador (migración 20261123200000_equipo_tomado_lo_escribe_su_anotador).
 * Es definitivo: ese celular no anota ese equipo; reintentar no sirve y el pendiente se descarta.
 */
export const EQUIPO_DE_OTRO_ANOTADOR_DETAIL = 'equipo_de_otro_anotador'

/**
 * DETAIL del P0003 del trigger `ronda_equipos_terminado_guard` (migración 20261127150000_terminar_equipo_de_ronda):
 * golpes distintos para un equipo que ya terminó su tarjeta. Definitivo como el de equipo ajeno: no es sesión vencida
 * y reintentar da lo mismo (corregir pasa por reabrir el equipo).
 */
export const EQUIPO_TERMINADO_DETAIL = 'equipo_terminado'

/**
 * DETAIL del P0003 de `finalizar_ronda_libre` cuando una ronda neto tiene un equipo de club sin hándicap (migración
 * 20261129100000_handicap_de_equipo_de_club): el resultado neto no existe todavía. Predicado TS:
 * `faltaHandicapDeClub` (`@/golf/ronda-libre/equipos-de-club`).
 */
export const FALTA_HANDICAP_EQUIPO_DETAIL = 'falta_handicap_equipo'

/** `finalizar_ronda_libre` no cerró porque falta el hándicap de un equipo de club. Firme: hay que escribirlo antes. */
export function esRechazoPorFaltaDeHandicap(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  return error?.code === RONDA_ERRCODE.FORBIDDEN && error.details === FALTA_HANDICAP_EQUIPO_DETAIL
}

/**
 * El servidor rechazó los golpes de un equipo que lo anota otro celular (`EQUIPO_DE_OTRO_ANOTADOR_DETAIL`). Sólo eso:
 * el equipo terminado es `esRechazoDeEquipoTerminado` (el golpe es propio y se aparta, no se descarta).
 */
export function esRechazoDeEquipoAjeno(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  return error?.code === RONDA_ERRCODE.FORBIDDEN && error.details === EQUIPO_DE_OTRO_ANOTADOR_DETAIL
}

/**
 * El servidor rechazó los golpes de un equipo que ya terminó su tarjeta (`EQUIPO_TERMINADO_DETAIL`). Definitivo y no es
 * sesión, como el de equipo ajeno, pero el golpe es legítimo: quien lo trata lo aparta en el
 * teléfono (`apartarRechazados`) en vez de descartarlo, y «Corregir mi tarjeta» lo devuelve.
 */
export function esRechazoDeEquipoTerminado(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  return error?.code === RONDA_ERRCODE.FORBIDDEN && error.details === EQUIPO_TERMINADO_DETAIL
}

/**
 * DETAIL del P0003 de `upsert_ronda_libre_scores`, `upsert_ronda_equipos_scores` y `marcar_drive_equipo` cuando la
 * tarjeta es de un torneo con anotador (`admin_mode`) y quien escribe nunca la anotó (migración
 * 20261201100000_tarjeta_de_torneo_un_anotador, rama 'ajeno' de `escritura_de_tarjeta_de_torneo`). Los drives lo dan
 * también al anotador desactivado ('tarde'). Definitivo: reintentar da lo mismo y no es sesión vencida.
 */
export const TARJETA_DE_OTRO_ANOTADOR_DETAIL = 'tarjeta_de_otro_anotador'

/**
 * DETAIL del error SINTÉTICO que arma la capa de datos (`ronda-libre-scores.ts`) cuando la RPC de golpes responde el
 * centinela `{"anotador_desactivado": true}` (misma migración, rama 'tarde'): el servidor guardó los golpes como
 * tardíos para que los revise el organizador, sin tocar la tarjeta. Salen de pendientes (ya están en el servidor) y no
 * se reintentan; este teléfono dejó de anotar.
 */
export const ANOTADOR_DESACTIVADO_DETAIL = 'anotador_desactivado'

/** Los golpes llegaron como tardíos: este teléfono ya no anota la tarjeta (`ANOTADOR_DESACTIVADO_DETAIL`). */
export function esRechazoDeAnotadorDesactivado(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  return error?.code === RONDA_ERRCODE.FORBIDDEN && error.details === ANOTADOR_DESACTIVADO_DETAIL
}

/** La tarjeta de torneo la anota otra cuenta y esta nunca la anotó (`TARJETA_DE_OTRO_ANOTADOR_DETAIL`). */
export function esRechazoDeTarjetaAjena(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  return error?.code === RONDA_ERRCODE.FORBIDDEN && error.details === TARJETA_DE_OTRO_ANOTADOR_DETAIL
}

/** Rechazo porque la tarjeta de torneo la anota otro teléfono (tardío o ajeno): definitivo y nunca de sesión. */
export function esRechazoPorOtroAnotador(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  return esRechazoDeAnotadorDesactivado(error) || esRechazoDeTarjetaAjena(error)
}

/**
 * El cierre de una tarjeta de torneo con anotador no se hizo y no hay que mostrarla «terminada»: la anota otra cuenta
 * (`tarjeta_de_otro_anotador`) o el servidor no vio sesión (`sin sesión`, 20261201100000). La ronda sigue en curso.
 */
export function esCierreQueNoCerroLaTarjeta(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  return esRechazoDeTarjetaAjena(error) || esRechazoSinSesion(error)
}

/** P0003 con DETAIL `sin sesión`: el servidor no vio `auth.uid()` (sesión vencida o cerrada en el teléfono). */
export function esRechazoSinSesion(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  return error?.code === RONDA_ERRCODE.FORBIDDEN && error.details === RONDA_SIN_SESION_DETAIL
}

/** Código del error sintético de "venció el plazo". Sin red postgrest-js no lanza: devuelve `code: ''`. */
export const ERRCODE_SIN_RESPUESTA = 'SIN_RESPUESTA'

/**
 * Un rechazo que puede ser la sesión: cualquier respuesta del servidor (no de transporte: ni `''` sin red ni
 * `SIN_RESPUESTA`) salvo el P0003 de la ronda demo. No se decide por el código porque cada RPC rebota distinto
 * sin sesión: `upsert_ronda_libre_scores` (anon puede ejecutarla) da P0003; `upsert_ronda_equipos_scores` (anon
 * sin EXECUTE) da 42501. Quien lo recibe mira la sesión del teléfono (`sesionDelScorer`) y sólo `sin_sesion`
 * cuenta como sesión perdida. Lo usan los dos scorers de ronda libre.
 */
export function rechazoQuePuedeSerSesion(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  if (!error?.code || error.code === ERRCODE_SIN_RESPUESTA) return false
  // La tarjeta de torneo ajena NO se excluye: con `auth.uid()` NULL (sesión perdida, anon conserva EXECUTE) el servidor
  // también la da por ajena. Solo el centinela del anotador desactivado es con certeza "no es la sesión".
  return !(error.code === RONDA_ERRCODE.FORBIDDEN && (error.details === RONDA_DEMO_DETAIL || esRechazoDeEquipoAjeno(error) || esRechazoDeEquipoTerminado(error) || esRechazoDeAnotadorDesactivado(error)))
}

/**
 * Respuesta firme de `finalizar_ronda_libre`: el servidor decidió (ya estaba cerrada, sin permiso, no existe).
 * Cualquier otro error deja sin saber si cerró (sin red: `{ code: '' }`; plazo vencido; 5xx; sesión caída), y
 * quien finaliza tiene que poder reintentar. No es `esNoReintentable`: esa considera reintentable a P0003.
 */
export function esRechazoDelCierre(error: { code?: string | null } | null | undefined): boolean {
  return !!error?.code && (Object.values(RONDA_ERRCODE) as string[]).includes(error.code)
}

/** Errcode de Postgres de un parámetro inválido (p. ej. un punto especial que no está en las reglas de la Timba). */
const PARAMETRO_INVALIDO = '22023'

/**
 * Respuestas de las RPC de escritura de ronda libre (golpes, puntos especiales, retiros) con las que reintentar
 * NO sirve. Ojo: no reintentar no es descartar (ver `esRechazoQueDescarta`): P0002 (ronda finalizada) para los
 * envíos, pero lo que no subió se guarda, porque la ronda se puede reabrir (reabrir un torneo devuelve sus rondas
 * a 'en_curso') y esos golpes son lo único que hay.
 *
 * Todo lo demás se reintenta, en particular:
 *  - sin red: postgrest-js NO lanza, devuelve `{ code: '', status: 0 }` (y `SIN_RESPUESTA` si venció el plazo);
 *  - 5xx / caída del servidor;
 *  - P0003 (FORBIDDEN): lo típico es una sesión vencida, y al volver a entrar el mismo envío pasa.
 */
const RECHAZOS_DEFINITIVOS: readonly string[] = [
  RONDA_ERRCODE.NOT_FOUND,
  RONDA_ERRCODE.FINALIZED,
  RONDA_ERRCODE.INVALID_DELTA,
  PARAMETRO_INVALIDO,
]

export function esNoReintentable(error: { code?: string | null; details?: string | null } | null | undefined): boolean {
  // P0003 de equipo ajeno o terminado, o de tarjeta de torneo de otro anotador: definitivo (no es sesión vencida;
  // reintentar da lo mismo).
  return !!error?.code && (RECHAZOS_DEFINITIVOS.includes(error.code) || esRechazoDeEquipoAjeno(error) || esRechazoDeEquipoTerminado(error)
    || esRechazoPorOtroAnotador(error))
}

/**
 * Rechazo con el que el cambio sale de pendientes y se pierde: el servidor no lo va a aceptar nunca (la ronda o
 * el jugador ya no están, el valor es inválido). Es `esNoReintentable` menos P0002: una ronda finalizada se
 * puede reabrir, así que lo pendiente se guarda en el teléfono (sin reintentar) y sube al reabrirse.
 */
export function esRechazoQueDescarta(error: { code?: string | null } | null | undefined): boolean {
  return esNoReintentable(error) && error?.code !== RONDA_ERRCODE.FINALIZED
}

/**
 * Rechazo con el que una marca de la Timba (puntos especiales y retiros) sale de la cola. Igual que
 * `esRechazoQueDescarta` (P0002 la deja pendiente: la ronda se puede reabrir) más P0003: en golpes P0003 puede ser una sesión vencida porque el upsert de golpes tiene grant para anon (sin sesión
 * llega a la función y ella rechaza). Las RPC de la Timba NO tienen grant para anon: una sesión caída llega antes,
 * como 42501 o PGRST301/303, y se reintenta. Acá P0003 es permanente (ronda demo, o sin permiso sobre un jugador
 * con cuenta): reintentarlo dejaría la marca trabando la cola para siempre.
 */
export function esRechazoDefinitivoDeTimba(error: { code?: string | null } | null | undefined): boolean {
  return esRechazoQueDescarta(error) || error?.code === RONDA_ERRCODE.FORBIDDEN
}

type RpcClient = Pick<SupabaseClient, 'rpc'>

/**
 * DETAIL del P0003 de `descartar_ronda_libre` cuando alguna tarjeta de la ronda ya está en un historial
 * (migración 20261124120000_descartar_solo_ronda_en_curso). Definitivo: la ronda ya no se descarta.
 */
export const RONDA_CON_TARJETAS_GUARDADAS_DETAIL = 'ronda con tarjetas guardadas'

/** DETAIL del P0003 de `descartar_ronda_libre` para una ronda ligada a un torneo (migración 20260929b). */
export const RONDA_DE_TORNEO_DETAIL = 'ronda de torneo'

/** DETAIL del P0003 de `descartar_ronda_libre` cuando otra tabla la referencia (p. ej. taiger_sessions). */
export const RONDA_CON_DATOS_ASOCIADOS_DETAIL = 'ronda con datos asociados'

/** Mensaje para el usuario según el error del RPC de descarte. */
export function mensajeErrorDescartar(error: Pick<PostgrestError, 'code' | 'details' | 'message'>): string {
  if (error.code === RONDA_ERRCODE.FORBIDDEN) {
    if (error.details === RONDA_DE_TORNEO_DETAIL) return 'Las rondas de un torneo no se pueden descartar.'
    if (error.details === RONDA_CON_DATOS_ASOCIADOS_DETAIL) return 'Esta ronda tiene datos asociados y no se puede descartar.'
    if (error.details === RONDA_CON_TARJETAS_GUARDADAS_DETAIL) return 'Ya hay una tarjeta de esta ronda en un historial: no se puede descartar.'
    return 'Solo quien creó la ronda puede descartarla.'
  }
  if (error.code === RONDA_ERRCODE.NOT_FOUND) return 'Esta ronda ya no existe.'
  if (error.code === RONDA_ERRCODE.FINALIZED) return 'Esta ronda ya terminó y no se puede descartar.'
  return 'No se pudo descartar la ronda. Intenta de nuevo.'
}

/**
 * Borra la ronda con sus jugadores y equipos, en una sola transacción.
 * Solo el creador; nunca una ronda de torneo.
 *
 * `noExiste`: el servidor respondió P0001, la ronda ya no está. Pasa cuando un intento anterior
 * la borró y la respuesta se perdió (mala señal): para quien descarta es un descarte hecho, y los
 * dos scorers siguen por el camino de éxito (limpiar las copias locales y salir). Sólo P0001:
 * sin red, 5xx o sin permiso la ronda puede seguir viva y no se limpia nada.
 *
 * Con plazo y sin lanzar: un RPC colgado (mala señal, app en segundo plano) dejaba tomado el cierre del scorer y
 * Finalizar no respondía. Vencido, es "sin respuesta" (se puede reintentar); si el borrado igual llegó, el siguiente
 * Finalizar lo ve como ronda que ya no existe.
 *
 * `cerrada`: el servidor dijo que esta ronda ya no se descarta, nunca más (migración 20261124120000): P0002
 * (ya no está en curso) o P0003 con `RONDA_CON_TARJETAS_GUARDADAS_DETAIL` (alguien guardó su tarjeta en su
 * historial) o `RONDA_DE_TORNEO_DETAIL` (tarjeta de un torneo, LB-38). Los dos scorers dejan de ofrecer «Descartar
 * ronda».
 */
export async function descartarRondaLibre(
  supabase: RpcClient,
  codigo: string,
): Promise<{ error: string | null; noExiste: boolean; cerrada: boolean }> {
  let error: PostgrestError | null
  try {
    ;({ error } = await conTimeout(supabase.rpc('descartar_ronda_libre', { p_codigo: codigo }), PLAZO_GUARDADO_MS))
  } catch {
    return {
      error: mensajeErrorDescartar({ code: ERRCODE_SIN_RESPUESTA, details: '', message: '' }),
      noExiste: false,
      cerrada: false,
    }
  }
  if (!error) return { error: null, noExiste: false, cerrada: false }
  return {
    error: mensajeErrorDescartar(error),
    noExiste: error.code === RONDA_ERRCODE.NOT_FOUND,
    cerrada: error.code === RONDA_ERRCODE.FINALIZED
      || (error.code === RONDA_ERRCODE.FORBIDDEN
        && (error.details === RONDA_CON_TARJETAS_GUARDADAS_DETAIL || error.details === RONDA_DE_TORNEO_DETAIL)),
  }
}
