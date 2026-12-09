/**
 * Categoría Golfers+ por índice — FUENTE ÚNICA (antes src/lib/mi-golf/niveles.ts).
 * Bandas de índice, categoría vecina mejor (`nombre_siguiente`) y peor (`nombre_anterior`).
 */
import type { IndiceVisible } from '@/golf/core/indice-visible'

export type NivelNombre = 'Novato' | 'Amateur' | 'Intermedio' | 'Avanzado' | 'Scratch'

export type Nivel = {
  nombre: NivelNombre
  indice_min: number
  indice_max: number
  posicion_en_banda: number
  golpes_hasta_siguiente: number | null
  /** Categoría mejor (índice más bajo); null en Scratch. */
  nombre_siguiente: NivelNombre | null
  /** Categoría peor (índice más alto); null en Novato. Rotula el otro extremo de la banda. */
  nombre_anterior: NivelNombre | null
}

type NivelDef = {
  nombre: NivelNombre
  min: number
  max: number
}

export const NIVELES_ORDEN: NivelNombre[] = ['Novato', 'Amateur', 'Intermedio', 'Avanzado', 'Scratch']

const NIVELES: NivelDef[] = [
  { nombre: 'Scratch', min: 0, max: 3 },
  { nombre: 'Avanzado', min: 3, max: 10 },
  { nombre: 'Intermedio', min: 10, max: 18 },
  { nombre: 'Amateur', min: 18, max: 28 },
  { nombre: 'Novato', min: 28, max: Infinity },
]

/**
 * Categoría del índice que se le muestra al jugador (`profiles.indice` vía `indiceVisible`).
 * @deprecated Regla anterior al rediseño de Mi Golf (9-dic-2026). La categoría sale de
 * `categoriaDelJugador`. Queda solo para /perfil y la pestaña Identidad actual, que se
 * recablean en el PR3/PR4 del rediseño; no agregar consumidores nuevos.
 */
export function nivelDelIndice(indice: IndiceVisible): Nivel | null {
  return indice.estado === 'con-indice' ? getNivel(indice.valor) : null
}

/** De qué índice sale la categoría. */
export type FuenteDeCategoria = 'fedegolf' | 'golfers'

export interface CategoriaDelJugador {
  nivel: Nivel
  fuente: FuenteDeCategoria
}

const esIndice = (x: number | null | undefined): x is number => typeof x === 'number' && Number.isFinite(x)

/**
 * Categoría del jugador — FUENTE ÚNICA de qué índice la decide (decisión de Juanjo, 9-dic-2026):
 * con índice FedeGolf VIGENTE, la categoría es la de ese índice («según tu índice FedeGolf»);
 * sin él, la del índice Golfers+. `indiceFedegolf` debe venir de `indiceFedegolfVigente(estado)`
 * (`@/lib/fedegolf/estado-vinculo`): con reconexión vale el último conocido; si FedeGolf dijo
 * «sin índice vigente», no define la categoría y cae al Golfers+. Sin ninguno de los dos, sin categoría (null): nunca se inventa un índice.
 */
export function categoriaDelJugador(indices: {
  indiceFedegolf: number | null | undefined
  indiceGolfers: number | null | undefined
}): CategoriaDelJugador | null {
  if (esIndice(indices.indiceFedegolf)) return { nivel: getNivel(indices.indiceFedegolf), fuente: 'fedegolf' }
  if (esIndice(indices.indiceGolfers)) return { nivel: getNivel(indices.indiceGolfers), fuente: 'golfers' }
  return null
}

export function getNivel(indice: number): Nivel {
  const idxClamp = Math.max(0, indice)

  // Find the appropriate level. At boundaries, prefer the better level (earlier in NIVELES)
  // max is inclusive for the range
  let def = NIVELES[NIVELES.length - 1]
  for (let i = 0; i < NIVELES.length; i++) {
    const n = NIVELES[i]
    if (idxClamp >= n.min && (n.max === Infinity || idxClamp <= n.max)) {
      def = n
      break
    }
  }

  const siguienteIdx = NIVELES_ORDEN.indexOf(def.nombre) + 1
  const siguienteNombre = siguienteIdx < NIVELES_ORDEN.length ? NIVELES_ORDEN[siguienteIdx] : null
  const anteriorNombre = siguienteIdx - 2 >= 0 ? NIVELES_ORDEN[siguienteIdx - 2] : null

  const posicion_en_banda =
    def.max === Infinity
      ? 0
      : 1 - (idxClamp - def.min) / (def.max - def.min)

  const golpes_hasta_siguiente = siguienteNombre ? Math.max(0, idxClamp - def.min) : null

  return {
    nombre: def.nombre,
    indice_min: def.min,
    indice_max: def.max === Infinity ? def.min + 10 : def.max,
    posicion_en_banda,
    golpes_hasta_siguiente,
    nombre_siguiente: siguienteNombre,
    nombre_anterior: anteriorNombre,
  }
}
