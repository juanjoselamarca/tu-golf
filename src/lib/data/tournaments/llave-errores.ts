// src/lib/data/tournaments/llave-errores.ts
//
// Lo que el organizador lee cuando la llave le impide borrar o mover a un inscrito. Módulo aparte de `llave.ts` (que
// importa la lectura del inicio, de servidor) porque `deletePlayer` corre también en el cliente (`usePlayers`).

/**
 * Borrar a quien está en la llave (FK NO ACTION de los cruces) da 23503: el organizador lee qué hacer. Re-armar no
 * sirve (el armado toma a todos los aprobados): hay que desarmarla, desde la pestaña Llave (PR 6 del plan).
 */
export const MENSAJE_JUGADOR_EN_LA_LLAVE = 'Este jugador está en la llave. Para borrarlo hay que desarmar la llave, desde la pestaña Llave.'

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

/** El error que lanza `deletePlayer` cuando el inscrito está en la llave: su `message` es el texto para el organizador. */
export class ErrorJugadorEnLaLlave extends Error {
  constructor() {
    super(MENSAJE_JUGADOR_EN_LA_LLAVE)
    this.name = 'ErrorJugadorEnLaLlave'
  }
}
