/**
 * `code` de las respuestas 403 de `/api/game` (`upsert_score`). Fuente única: la ruta los emite y el
 * scorer del torneo los lee (`clasificarRespuestaScore`) para decir al jugador qué pasó y por dónde sale.
 *
 * - `player_withdrawn`: el jugador está retirado o descalificado. Reinscribirse no corresponde.
 * - `guest_token_invalid`: el token de invitado no verifica (acceso de invitado roto).
 * - `guest_not_owner`: el token verifica, pero la tarjeta es de otro jugador (eligió mal en "¿Quién
 *   eres?", o un guestId viejo en un teléfono que hoy anota con cuenta).
 * Con los dos, el scorer reintenta UNA vez sin headers de invitado antes de rendirse.
 */
export const CODIGO_JUGADOR_RETIRADO = 'player_withdrawn'
export const CODIGO_INVITADO_NO_DUENO = 'guest_not_owner'
export const CODIGO_TOKEN_INVITADO_INVALIDO = 'guest_token_invalid'

/**
 * `code` de `POST /api/torneos/[slug]/tarjeta` (asegurar la tarjeta de la ronda vigente).
 * - `card_not_yours` (403): hay sesión, pero no es el jugador ni el organizador del torneo.
 * - `sin_soporte` (503): la función SQL aún no está en la base (deploy antes de aplicar la
 *   migración). El scorer sigue con el flujo de papel, sin decir "sin conexión".
 * El invitado ajeno o con token roto recibe los mismos `guest_not_owner` / `guest_token_invalid`.
 */
export const CODIGO_TARJETA_AJENA = 'card_not_yours'
export const CODIGO_TARJETA_SIN_SOPORTE = 'sin_soporte'

/**
 * Campo del body de `upsert_score`: con `true`, una stat (`putts`/`fairway_hit`/`gir`) en `null` BORRA la columna;
 * sin él, el null se ignora como antes. El scorer del organizador lo manda porque omite las stats que no tocó y
 * manda null sólo cuando el organizador la borró. Un bundle viejo en caché mandaba `putts: holePutts[h] ?? null`
 * en cada golpe: sin el campo, ese null no borra nada.
 */
export const CAMPO_STATS_NULL_BORRA = 'stats_null_borra'

/**
 * `code` del 409 de `upsert_score` / `finalize_round` cuando el torneo juega con tarjetas de grupo
 * (`juegaConTarjetasDeGrupo`): ahí se anota en la ronda del grupo, que es lo que leen el leaderboard y el en vivo.
 * Un golpe en `hole_scores` no contaría en ninguna parte. El scorer lo lee como rechazo permanente (no reintenta).
 */
export const CODIGO_TORNEO_POR_GRUPOS = 'torneo_por_grupos'

/**
 * `code` de `reopen_tarjeta` (reabrir UNA tarjeta de grupo con el torneo en juego). Fuente única: la acción los emite
 * y el panel los lee (`pedirReabrirTarjeta`).
 * - `tarjeta_en_curso` (409): no estaba finalizada (doble toque o reintento): el panel lo toma como hecho.
 * - `tarjeta_no_encontrada` (404): el grupo no es del torneo o no tiene tarjeta.
 */
export const CODIGO_TARJETA_EN_CURSO = 'tarjeta_en_curso'
export const CODIGO_TARJETA_NO_ENCONTRADA = 'tarjeta_no_encontrada'
