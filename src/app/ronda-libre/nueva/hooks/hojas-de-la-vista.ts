import type { Hoja, Vista } from './navegacion-de-nueva-ronda'
import type { NuevaRonda } from './useNuevaRonda'

type Formulario = Pick<NuevaRonda, 'creador' | 'form' | 'juego'> & {
  /** Hay un jugador de la ronda elegido para la ficha (`usePasoDeJugadores`). */
  hayFicha: () => boolean
  /** Se juega por equipos, con jugadores (`useEquiposDelPaso2`). */
  hayEquipos: boolean
  /** El equipo elegido tiene HCP que explicar. */
  hayHcpDelEquipo: () => boolean
  /** La frase de la Timba tiene el valor elegido (`useValorDeLaTimba`). */
  hayValorDeTimba: () => boolean
}

/** Mientras no llega la última ronda no se ofrece nada: lo que se tocara lo pisaría la precarga. */
export const esperandoLaPrecarga = ({ creador, form }: Pick<Formulario, 'creador' | 'form'>) => !creador.cargado && !form.cancha

const siempre = () => true

/** Qué hojas dibuja cada vista y cuándo. Una hoja nueva se anota acá: sin su línea, no se abre. */
const HOJAS_DE: Readonly<Record<Vista, Partial<Record<Hoja, (f: Formulario) => boolean>>>> = {
  paso1: {
    fecha: f => !esperandoLaPrecarga(f),
    // Con 9 hoyos no hay salida: el nueve elegido ya dice dónde se empieza.
    salida: f => !esperandoLaPrecarga(f) && f.form.hoyosElegidos === 18,
    planes: f => f.form.netoBloqueado,
    'como-se-juega': f => f.juego !== null,
  },
  cancha: {},
  mas: { 'como-se-juega': siempre },
  timba: { 'como-se-juega': siempre, 'valor-del-juego': f => f.hayValorDeTimba() },
  skins: { 'como-se-juega': siempre },
  paso2: { ficha: f => f.hayFicha(), equipos: f => f.hayEquipos, 'hcp-del-equipo': f => f.hayHcpDelEquipo() },
  agregar: {},
  ficha: {},
}

/**
 * ¿La vista puede mostrar esa hoja con lo elegido ahora? Es la única respuesta: la usan el botón que la abre y la navegación,
 * que con «adelante» puede volver a una hoja que ya no corresponde (la salida después de pasar a 9 hoyos).
 */
export const puedeMostrar = (f: Formulario, vista: Vista, hoja: Hoja): boolean => HOJAS_DE[vista][hoja]?.(f) ?? false
