// src/golf/courses/tee-equivalente.ts
//
// Al cambiar la cancha de un torneo, el tee que el organizador eligió para cada inscrito (`players.tee_id`) apunta a
// una fila de la cancha ANTERIOR. `resolvePlayerTee` no la encuentra en la nueva y el jugador caía en silencio a
// `tee: null` (sin rating ni slope: sin hándicap de juego). Acá se busca el mismo tee en la cancha nueva: mismo
// nombre y mismo género. Si no hay uno inequívoco, queda sin tee y la pantalla avisa cuántos hay que volver a elegir.

import { normalizeGender } from './gender-variant'

export interface TeeParaRemapear {
  id: string
  nombre: string
  genero?: string | null
}

/**
 * El tee de `teesNuevos` equivalente a `viejo`: mismo nombre (sin mayúsculas ni espacios de más) y mismo género.
 * Sin género en el viejo, vale solo si hay UN tee con ese nombre (si hay rojo VARONES y rojo DAMAS, adivinar cambia
 * el rating). null si no hay equivalente.
 */
export function teeEquivalente<T extends TeeParaRemapear>(viejo: TeeParaRemapear, teesNuevos: readonly T[]): T | null {
  const nombre = viejo.nombre.trim().toLowerCase()
  const mismoNombre = teesNuevos.filter((t) => t.nombre.trim().toLowerCase() === nombre)
  if (mismoNombre.length === 0) return null
  const genero = normalizeGender(viejo.genero)
  if (genero) return mismoNombre.find((t) => normalizeGender(t.genero) === genero) ?? null
  return mismoNombre.length === 1 ? mismoNombre[0] : null
}

export interface CambioDeTee { playerId: string; teeId: string | null }

/**
 * Los `tee_id` a escribir al pasar el torneo a la cancha nueva. Un inscrito sin tee elegido no se toca (su tee sale
 * del modo del torneo); uno cuyo tee ya es de la cancha nueva, tampoco. `sinEquivalente` cuenta los que quedan sin tee.
 */
export function remapearTeesDeInscritos(
  inscritos: ReadonlyArray<{ id: string; tee_id: string | null }>,
  teesViejos: ReadonlyMap<string, TeeParaRemapear>,
  teesNuevos: readonly TeeParaRemapear[],
): { cambios: CambioDeTee[]; sinEquivalente: number } {
  const idsNuevos = new Set(teesNuevos.map((t) => t.id))
  const cambios: CambioDeTee[] = []
  let sinEquivalente = 0
  for (const p of inscritos) {
    if (!p.tee_id || idsNuevos.has(p.tee_id)) continue
    const viejo = teesViejos.get(p.tee_id)
    const nuevo = viejo ? teeEquivalente(viejo, teesNuevos) : null
    if (!nuevo) sinEquivalente++
    cambios.push({ playerId: p.id, teeId: nuevo?.id ?? null })
  }
  return { cambios, sinEquivalente }
}
