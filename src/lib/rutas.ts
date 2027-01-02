/**
 * FUENTE ÚNICA de "¿esta ruta es una pantalla de anotar golpes?".
 *
 * Scorers: `/ronda-libre/X/score`, `/ronda-libre/X/score-grupo`, `/torneo/X/score`,
 * `/organizador/X/scoring`. En ellas no se superpone nada a la barra inferior del
 * scorer (Anterior / Siguiente / Finalizar): se usa en cancha, con una mano y apuro.
 *
 * `src/components/Navbar.tsx` (archivo protegido) mantiene su copia inline del mismo
 * criterio; se migra cuando se toque con el protocolo de archivos protegidos.
 */
export function esRutaDeScoring(pathname: string | null | undefined): boolean {
  return !!pathname && (pathname.includes('/score') || pathname.includes('/scoring'))
}

/**
 * Prefix of an event's public page (`/evento/<slug>`), the link that gets shared.
 * `src/components/Navbar.tsx` (protected file) keeps its own inline copy; migrate it when
 * that file is touched under the protected-files protocol.
 */
export const EVENT_ROUTE_PREFIX = '/evento/'

export function isEventRoute(pathname: string | null | undefined): boolean {
  return !!pathname?.startsWith(EVENT_ROUTE_PREFIX)
}

/**
 * Donde el jugador agrega o corrige su índice oficial (`profiles.indice`): /perfil
 * abre el formulario de edición y lleva el foco al campo del índice. Lo usa el CTA
 * "Agrega tu índice" de las pantallas que muestran el índice (`indiceVisible`).
 */
export const PARAM_EDITAR_INDICE = { clave: 'editar', valor: 'indice' } as const
export const RUTA_EDITAR_INDICE = `/perfil?${PARAM_EDITAR_INDICE.clave}=${PARAM_EDITAR_INDICE.valor}`

/**
 * Donde el jugador vincula (o reconecta) su cuenta FedeGolf: /perfil abre el formulario de
 * vínculo. Lo usan «Vincular FedeGolf» y «Reconectar» de Mi Golf.
 */
export const PARAM_VINCULAR_FEDEGOLF = { clave: 'fedegolf', valor: 'vincular' } as const
export const RUTA_VINCULAR_FEDEGOLF = `/perfil?${PARAM_VINCULAR_FEDEGOLF.clave}=${PARAM_VINCULAR_FEDEGOLF.valor}`

/** Anotar una ronda nueva (ronda libre). Lo usan los «Anotar una ronda» de Mi Golf. */
export const RUTA_NUEVA_RONDA = '/ronda-libre/nueva'

/** La pantalla de crear una ronda: su botón va fijo abajo, y nada que salga solo se le pone encima. */
export const esRutaDeNuevaRonda = (pathname: string | null | undefined): boolean => pathname === RUTA_NUEVA_RONDA

/** Las rondas del jugador para gestionarlas (editar, borrar, agregar): «Historial» de la pestaña Rondas de Mi Golf. */
export const RUTA_HISTORIAL = '/perfil/historial'

/** La tarjeta de una ronda del historial (la del dueño): cada fila de la pestaña Rondas lleva a ella. */
export const rutaDeRondaDelHistorial = (id: string): string => `${RUTA_HISTORIAL}/${encodeURIComponent(id)}`

/** Unirse a un torneo con su código. */
export const RUTA_UNIRME_A_TORNEO = '/torneo/unirme'

/** Crear un torneo. */
export const RUTA_ORGANIZAR_TORNEO = '/organizador/nuevo'

/** La ficha de un torneo (la que decide qué ve cada uno: inscribirse, su tarjeta, el en vivo, los resultados). */
export const rutaDelTorneo = (slug: string): string => `/torneo/${encodeURIComponent(slug)}`
