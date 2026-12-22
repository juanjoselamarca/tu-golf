// src/golf/courses/par-del-catalogo.ts — Par por hoyo de una tarjeta importada (Garmin, foto), SÓLO desde el catálogo.
// Sin un par cierto del catálogo no se inventa ninguno (#1059): va `undefined` y al guardar
// lo resuelve la cancha (`resolverTarjetaImportada`), que lo deja null si es ambiguo.

import { esParDeHoyo, tieneNumerosDeHoyoUnicos } from '@/golf/core/holes'
import { nombreDeRecorridoNormalizado } from '@/golf/courses/course-name'

export interface HoyoDelCatalogoConRecorrido {
  recorrido: string | null
  numero: number
  par: number
}

/**
 * Par por número de hoyo ("1".."18") para la tarjeta importada de `nombreCancha` (Garmin, foto):
 * - club de un solo recorrido: sus hoyos, si cada número aparece una sola vez
 *   (`tieneNumerosDeHoyoUnicos`, el criterio de `catalogoPorHoyo`) y alcanzan los jugados;
 * - club de varios recorridos, 18 hoyos: la combinación que nombra Garmin tras el «~»
 *   («Norte-Sur», «Pacífico Norte / Andes Pro»): la ida es el primer recorrido y la vuelta el
 *   segundo (+9). Cada parte se compara con el nombre del recorrido por IGUALDAD normalizada
 *   (`nombreDeRecorridoNormalizado`); si alguna no calza exacto, undefined;
 * - cualquier otro caso (varios recorridos sin «~», combinación no encontrada, 9 hoyos de
 *   un club de varios recorridos, números repetidos): `undefined`. Antes se tomaban «los
 *   primeros 18 hoyos» del club en el orden de la consulta: un par real, pero de otros hoyos.
 */
export function parDelCatalogoPorNombreDeCancha(
  hoyos: readonly HoyoDelCatalogoConRecorrido[],
  nombreCancha: string,
  hoyosCompletados: number,
): Record<string, number> | undefined {
  if (hoyos.length === 0) return undefined
  const recorridos = new Map<string, HoyoDelCatalogoConRecorrido[]>()
  for (const h of hoyos) {
    const rec = h.recorrido || 'default'
    if (!recorridos.has(rec)) recorridos.set(rec, [])
    recorridos.get(rec)!.push(h)
  }
  const variosRecorridos = recorridos.size > 1 && !recorridos.has('default')

  const par: Record<string, number> = {}
  if (variosRecorridos) {
    if (hoyosCompletados !== 18) return undefined
    const combo = nombreCancha.match(/[~]\s*(.+)$/)?.[1].trim()
    if (!combo) return undefined
    const porNombre = new Map(Array.from(recorridos, ([nombre, filas]) => [nombreDeRecorridoNormalizado(nombre), filas]))
    const partes = partesDelCombo(combo, porNombre)
    if (!partes) return undefined
    const [ida, vuelta] = partes.map(p => porNombre.get(p))
    if (!esUnaVueltaDeNueve(ida) || !esUnaVueltaDeNueve(vuelta)) return undefined
    for (const h of ida) par[String(h.numero)] = h.par
    for (const h of vuelta) par[String(h.numero + 9)] = h.par
  } else {
    if (!tieneNumerosDeHoyoUnicos(hoyos) || hoyos.length < hoyosCompletados) return undefined
    for (const h of hoyos) par[String(h.numero)] = h.par
  }
  return Object.keys(par).length > 0 ? par : undefined
}

/**
 * Las dos partes de la combinación tras «~», normalizadas. Primero por separador
 * («Norte-Sur», «Norte – Sur», «Roja/Azul», «Norte + Sur», «Norte & Sur»); si no hay
 * separador, por espacios, pero sólo si salen exactamente 2 palabras y las dos calzan exacto
 * con un recorrido («Norte Sur» sí; «Pacífico Norte» solo no es una combinación). null si no.
 */
function partesDelCombo(combo: string, recorridos: ReadonlyMap<string, unknown>): [string, string] | null {
  const porSeparador = combo.split(/[+\-/–—&]/).map(nombreDeRecorridoNormalizado).filter(Boolean)
  if (porSeparador.length === 2) return [porSeparador[0], porSeparador[1]]
  if (porSeparador.length > 2) return null
  const palabras = nombreDeRecorridoNormalizado(combo).split(' ').filter(Boolean)
  return palabras.length === 2 && palabras.every(p => recorridos.has(p)) ? [palabras[0], palabras[1]] : null
}

/** ¿Un recorrido de 9 hoyos con números únicos dentro de 1..9? (si no, su «+9» no es la vuelta). */
function esUnaVueltaDeNueve(filas: readonly HoyoDelCatalogoConRecorrido[] | undefined): filas is readonly HoyoDelCatalogoConRecorrido[] {
  return filas != null && filas.length === 9 && tieneNumerosDeHoyoUnicos(filas) &&
    filas.every(h => Number.isInteger(h.numero) && h.numero >= 1 && h.numero <= 9)
}

/** El par por número con claves numéricas (lo que espera la reconstrucción por colores de la foto). */
export function paresConClaveNumerica(par: Readonly<Record<string, number>> | undefined): Record<number, number> | undefined {
  return par ? Object.fromEntries(Object.entries(par).map(([k, v]) => [Number(k), v])) : undefined
}

/**
 * El par de los hoyos 1..`hoyosJugados`, recortado a esas claves, sólo si TODAS traen un par
 * válido (`esParDeHoyo`); si no, undefined. Lo usa la lista de actividades de la foto, que
 * reconstruye golpes posicionales 1..N: una ficha numerada 10..18 (back 9) no tiene par en
 * 1..9 y la reconstrucción no debe rellenar con «?? 4» (#1059).
 */
export function parDeLosHoyosDesdeElUno(
  par: Readonly<Record<string, number>> | undefined,
  hoyosJugados: number,
): Record<string, number> | undefined {
  if (!par || !Number.isInteger(hoyosJugados) || hoyosJugados < 1) return undefined
  const out: Record<string, number> = {}
  for (let h = 1; h <= hoyosJugados; h++) {
    const p = par[String(h)]
    if (!esParDeHoyo(p)) return undefined
    out[String(h)] = p
  }
  return out
}
