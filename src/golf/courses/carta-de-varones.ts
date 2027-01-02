/**
 * src/golf/courses/carta-de-varones.ts
 *
 * FUENTE ÚNICA de «esta carta de damas se puede jugar con la ficha de varones». FedeGolf publica cada cancha en dos
 * fichas, y 56 de las de damas traen solo el Rojo: un varón no tiene tee ahí, pero en la hermana sí, y la hermana le
 * sirve a la dama su mismo Rojo (`teesConRojoDeDamas`). Por eso la ronda con un varón conocido usa la hermana.
 *
 * Solo si a nadie le cambia la cancha: mismo par, mismos hoyos y el Rojo de la dama es la misma fila. Con el par
 * distinto (El Alba, Papudo) no se cambia nada y queda el freno de `problemaDelNetoSinTee`.
 */
import { sinTeesParaElGenero, teesParaElGenero, tieneRojoPropio } from './tee-solo-damas'

export interface CartaParaComparar {
  parTotal: number | null
  hoyos: readonly { numero: number; par: number | null }[]
  tees: readonly { nombre: string; genero?: string | null; rating: number | null; slope: number | null }[]
}

const paresPorHoyo = (c: CartaParaComparar) => [...c.hoyos].sort((a, b) => a.numero - b.numero).map(h => `${h.numero}:${h.par}`).join(' ')

export function laCartaDeVaronesSirve(damas: CartaParaComparar, varones: CartaParaComparar): boolean {
  return sinTeesParaElGenero(damas.tees, 'M')
    && teesParaElGenero(varones.tees, 'M').some(t => t.rating != null && t.slope != null)
    && !tieneRojoPropio(varones.tees)
    && damas.parTotal === varones.parTotal
    && paresPorHoyo(damas) === paresPorHoyo(varones)
}
