import type { ModoJuego } from '@/golf/core/rules'
import type { EleccionDeJuego } from '../pantalla/juegos'

/**
 * La línea de ayuda bajo una opción, para quien arma su primera ronda. La prende
 * `NuevaRondaDosPasos` con `yaCreoUnaRonda === false`; la dibuja el `detalle` de `OpcionesEnFila`.
 */
const AYUDAS: Partial<Record<EleccionDeJuego | ModoJuego | 'mas', string>> = {
  stroke_play: 'cuenta cada golpe',
  match_play: 'se gana por hoyos',
  scramble: 'en equipo, una bola',
  mas: 'Timba, Skins y otros',
  neto: 'con hándicap',
  gross: 'golpes reales',
}

export const ayudaDe = (opcion: EleccionDeJuego | ModoJuego | 'mas', conAyuda: boolean): string | undefined =>
  conAyuda ? AYUDAS[opcion] : undefined
