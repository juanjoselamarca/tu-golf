/**
 * La navegación de «Nueva ronda» en dos pasos, sin React ni navegador: qué vistas hay, a dónde vuelve cada una y qué
 * movimientos valen. `useVistaDeNuevaRonda` la conecta al historial del teléfono.
 */

export type Vista = 'paso1' | 'cancha' | 'mas' | 'timba' | 'skins' | 'paso2' | 'agregar' | 'ficha'

/**
 * A dónde lleva «atrás» desde cada vista; `null` = sale de «Nueva ronda». Una vista se abre solo desde la suya, así el
 * historial del teléfono recorre siempre este mismo camino. `ficha` es la del invitado que se está agregando; la de
 * alguien que ya está en la lista es una hoja.
 */
export const ATRAS: Readonly<Record<Vista, Vista | null>> = {
  paso1: null,
  cancha: 'paso1',
  mas: 'paso1',
  timba: 'mas',
  skins: 'mas',
  paso2: 'paso1',
  agregar: 'paso2',
  ficha: 'agregar',
}

/** Lo que se abre encima de una vista, desde abajo. «Atrás» la cierra y deja la vista donde estaba. */
export const HOJAS = ['fecha', 'salida', 'planes', 'como-se-juega', 'ficha', 'como-se-lee', 'hcp-del-equipo', 'equipos', 'valor-del-juego'] as const
export type Hoja = (typeof HOJAS)[number]

export interface EstadoDeNavegacion {
  vista: Vista
  hoja: Hoja | null
}

export const INICIO: EstadoDeNavegacion = { vista: 'paso1', hoja: null }

export type AccionDeNavegacion =
  | { tipo: 'abrir'; vista: Vista }
  | { tipo: 'abrir-hoja'; hoja: Hoja }
  /** El historial se movió (atrás o adelante, del teléfono o de la pantalla): se va a donde él dice. */
  | { tipo: 'historial'; a: EstadoDeNavegacion }

export const esVista = (v: unknown): v is Vista => typeof v === 'string' && Object.hasOwn(ATRAS, v)
export const esHoja = (h: unknown): h is Hoja => (HOJAS as readonly unknown[]).includes(h)

/** Un movimiento que no vale devuelve el MISMO estado: quien llama sabe que no hay nada que anotar en el historial. */
export function navegar(estado: EstadoDeNavegacion, accion: AccionDeNavegacion): EstadoDeNavegacion {
  switch (accion.tipo) {
    case 'abrir':
      return estado.hoja === null && ATRAS[accion.vista] === estado.vista ? { vista: accion.vista, hoja: null } : estado
    case 'abrir-hoja':
      return estado.hoja === null ? { ...estado, hoja: accion.hoja } : estado
    case 'historial':
      return accion.a
  }
}

/** Un «atrás»: con una hoja abierta solo la cierra. `null` = sale de la pantalla. */
export function alVolver({ vista, hoja }: EstadoDeNavegacion): EstadoDeNavegacion | null {
  if (hoja) return { vista, hoja: null }
  const anterior = ATRAS[vista]
  return anterior && { vista: anterior, hoja: null }
}

/** Cuántos «atrás» hay hasta `destino`; 0 si ya se está ahí o si no queda en el camino de vuelta. */
export function pasosHasta(estado: EstadoDeNavegacion, destino: EstadoDeNavegacion): number {
  let pasos = 0
  for (let e: EstadoDeNavegacion | null = estado; e; e = alVolver(e), pasos++) {
    if (e.vista === destino.vista && e.hoja === destino.hoja) return pasos
  }
  return 0
}

/** Lo que se puede dibujar de `estado` ahora: él mismo o, si su hoja o su vista ya no corresponden, lo primero de abajo que sí. */
export function loQueCorresponde(
  estado: EstadoDeNavegacion,
  { puedeMostrar, puedeEstar }: { puedeMostrar: (vista: Vista, hoja: Hoja) => boolean; puedeEstar: (vista: Vista) => boolean },
): EstadoDeNavegacion {
  const va = (e: EstadoDeNavegacion) => puedeEstar(e.vista) && (e.hoja === null || puedeMostrar(e.vista, e.hoja))
  let e = estado
  for (let abajo = alVolver(e); abajo && !va(e); abajo = alVolver(e)) e = abajo
  return e
}
