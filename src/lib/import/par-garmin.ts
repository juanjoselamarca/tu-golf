// src/lib/import/par-garmin.ts — Par por hoyo de una tarjeta Garmin, SÓLO desde el catálogo.
// Sin un par cierto del catálogo no se inventa ninguno (#1059): va `undefined` y al guardar
// lo resuelve la cancha (`resolverTarjetaImportada`), que lo deja null si es ambiguo.

import { tieneNumerosDeHoyoUnicos } from '@/golf/core/holes'

export interface HoyoDelCatalogoGarmin {
  recorrido: string | null
  numero: number
  par: number
}

/**
 * Par por número de hoyo ("1".."18") para la tarjeta Garmin de `nombreCancha`:
 * - club de un solo recorrido: sus hoyos, si cada número aparece una sola vez
 *   (`tieneNumerosDeHoyoUnicos`, el criterio de `catalogoPorHoyo`) y alcanzan los jugados;
 * - club de varios recorridos, 18 hoyos: la combinación que nombra Garmin tras el «~»
 *   («Norte-Sur»): la ida es el primer recorrido y la vuelta el segundo (+9);
 * - cualquier otro caso (varios recorridos sin «~», combinación no encontrada, 9 hoyos de
 *   un club de varios recorridos, números repetidos): `undefined`. Antes se tomaban «los
 *   primeros 18 hoyos» del club en el orden de la consulta: un par real, pero de otros hoyos.
 */
export function parDeGarminDesdeCatalogo(
  hoyos: readonly HoyoDelCatalogoGarmin[],
  nombreCancha: string,
  hoyosCompletados: number,
): Record<string, number> | undefined {
  if (hoyos.length === 0) return undefined
  const recorridos = new Map<string, HoyoDelCatalogoGarmin[]>()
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
    // «Norte + Sur», «Norte-Sur», «Roja/Azul»…
    const partes = combo.split(/[\s+\-/]+/).map(s => s.trim()).filter(Boolean)
    if (partes.length < 2) return undefined
    const buscar = (nombre: string) => {
      const lower = nombre.toLowerCase()
      for (const [clave, filas] of recorridos) {
        if (clave.toLowerCase().includes(lower) || lower.includes(clave.toLowerCase())) return filas
      }
      return null
    }
    const ida = buscar(partes[0])
    const vuelta = buscar(partes[1])
    if (!ida || !vuelta) return undefined
    for (const h of ida) par[String(h.numero)] = h.par
    for (const h of vuelta) par[String(h.numero + 9)] = h.par
  } else {
    if (!tieneNumerosDeHoyoUnicos(hoyos) || hoyos.length < hoyosCompletados) return undefined
    for (const h of hoyos) par[String(h.numero)] = h.par
  }
  return Object.keys(par).length > 0 ? par : undefined
}
