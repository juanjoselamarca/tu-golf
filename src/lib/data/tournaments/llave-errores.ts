// src/lib/data/tournaments/llave-errores.ts
//
// Lo que el organizador lee cuando la llave le impide borrar o mover a un inscrito. Módulo aparte de `llave.ts` (que
// importa la lectura del inicio, de servidor) porque el panel (cliente) también lo lee.

/**
 * Borrar antes de iniciar a quien está en la llave la desarma primero (`borrarInscrito`, RPC `borrar_inscrito`): re-armar
 * no lo sacaría (el armado toma a todos los aprobados). El panel avisa que hay que armarla de nuevo.
 */
export const MENSAJE_LLAVE_DESARMADA = 'La llave se desarmó: ármala de nuevo en la pestaña Llave.'

/** Lo mismo con el torneo en juego: la llave ya no se re-arma, así que quien no sigue sale con WD. */
export const MENSAJE_JUGADOR_EN_LA_LLAVE_EN_JUEGO = 'Este jugador está en la llave: no se puede borrar con el torneo en juego. Retíralo con WD.'

/** Con la llave armada, los grupos los arma la llave: no se mueve a nadie entre ellos (hora y anotador sí se editan). */
export const MENSAJE_GRUPOS_DE_LA_LLAVE = 'Los matches de este torneo los arma la llave: no se mueven jugadores entre grupos.'

/** Con la llave armada tampoco se crean ni se borran grupos: cada uno es un cruce. */
export const MENSAJE_CREAR_O_BORRAR_GRUPO_DE_LA_LLAVE = 'Los matches de este torneo los arma la llave: no se crean ni se borran grupos.'

/** ¿El error es el FK de un cruce de la llave que impide borrar al inscrito (23503 sobre tournament_bracket_matches)? */
export function esJugadorEnLaLlave(error: unknown): boolean {
  const e = error as { code?: string | null; message?: string } | null
  return !!e && e.code === '23503' && (e.message ?? '').includes('tournament_bracket_matches')
}

