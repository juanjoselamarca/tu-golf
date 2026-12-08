/**
 * Tope del cupo de un torneo (`tournaments.max_players`): fuente única para el borrador
 * (`registrationConfigSchema`) y para la edición desde el panel (`updateMaxPlayers`).
 *
 * Sin tope, un número enorme escrito por error (o un cliente que no es la app) llegaba a la columna
 * `integer` de Postgres: pasado 2.147.483.647 la base rechaza el valor y el organizador veía
 * «No se pudo…» genérico (500), o el borrador no se podía publicar. Ningún torneo de golf tiene
 * más de 999 jugadores, así que el tope no estorba a nadie y deja el error en el campo.
 *
 * Módulo puro (sin servidor): lo importa el schema del borrador, que también corre en el navegador.
 */
export const CUPO_MAXIMO = 999

export const MENSAJE_CUPO_INVALIDO = `El cupo debe ser un número entero entre 1 y ${CUPO_MAXIMO} (o vacío para quitar el tope).`

export function esCupoValido(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= CUPO_MAXIMO
}
