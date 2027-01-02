/**
 * src/golf/courses/carta-de-varones.ts
 *
 * FUENTE ÚNICA de «esta carta de damas se puede jugar con la ficha de varones». FedeGolf publica cada cancha en dos
 * fichas, y 56 de las de damas traen solo el Rojo: un varón no tiene tee ahí, pero en la hermana sí, y la hermana le
 * sirve a la dama su mismo Rojo (`teesConRojoDeDamas`). Por eso la ronda con un varón conocido usa la hermana.
 *
 * QUÉ SE COMPARA: el par total, el número de hoyos y el par de cada hoyo, con los datos presentes en las dos fichas. Con otro
 * par (El Alba, Papudo) o sin hoyos cargados (Iquique, Barquito Chanaral) no se resuelve: queda el freno de `problemaDelNetoSinTee`.
 *
 * QUÉ NO SE COMPARA: el stroke index, que en varias de las canchas que sí se resuelven es distinto entre las dos fichas. Los golpes
 * de todos, la dama incluida, se reparten con el SI de la ficha de varones, igual que en toda ronda mixta que se crea sobre esa
 * ficha. Si la dama debiera recibirlos por el SI de su carta es una decisión de producto pendiente, y vale para todas.
 */
import { sinTeesParaElGenero, teesParaElGenero, tieneRojoPropio } from './tee-solo-damas'

export interface CartaParaComparar {
  parTotal: number | null
  hoyos: readonly { numero: number; par: number | null }[]
  tees: readonly { nombre: string; genero?: string | null; rating: number | null; slope: number | null }[]
}

/** Sin hoyos, sin par total o con un hoyo sin par no hay con qué comparar: dos fichas vacías no son la misma cancha. */
const sePuedeComparar = (c: CartaParaComparar) => c.parTotal != null && c.hoyos.length > 0 && c.hoyos.every(h => h.par != null)
const paresPorHoyo = (c: CartaParaComparar) => [...c.hoyos].sort((a, b) => a.numero - b.numero).map(h => `${h.numero}:${h.par}`).join(' ')

export function laCartaDeVaronesSirve(damas: CartaParaComparar, varones: CartaParaComparar): boolean {
  return sinTeesParaElGenero(damas.tees, 'M')
    && teesParaElGenero(varones.tees, 'M').some(t => t.rating != null && t.slope != null)
    && !tieneRojoPropio(varones.tees)
    && sePuedeComparar(damas) && sePuedeComparar(varones)
    && damas.parTotal === varones.parTotal
    && paresPorHoyo(damas) === paresPorHoyo(varones)
}
