import { compararParaElCruce } from '@/golf/torneo/armado-de-matches'
import { nombreDelSiguienteGrupo, ordenDelSiguienteGrupo } from '@/golf/torneo/salidas'
import { nombreDeLaPareja } from '@/lib/ronda/nombres-de-la-pareja'

/**
 * «Armar grupos» en un toque para lo que no es copa: los grupos de salida de un individual y las parejas o equipos.
 * Puro: sin Supabase ni React; lo escribe `useArmadoRapido`. El de la copa es `planDeMatches`.
 */

/** «lista»: como están inscritos (la lista pegada trae a los que juegan juntos, seguidos). «indice»: por su número. */
export type OrdenDelArmado = 'lista' | 'indice'

export interface LibreParaArmar { id: string; nombre: string; indice: number | null }
export interface GrupoParaArmar { id: string; nombre: string; orden: number; jugadores: number }

export interface GrupoDelArmado {
  /** El grupo vacío (o con espacio) que ya existía; null = se crea. */
  id: string | null
  nombre: string
  orden: number
  agregar: string[]
}
export interface PlanDeGrupos {
  grupos: GrupoDelArmado[]
  /** Equipos: los que no alcanzaron a completar uno. En individual, nadie queda fuera. */
  fuera: string[]
}

/**
 * De cuántos es cada grupo de salida: lo más parejo posible y sin pasar de `tamano`. 25 de a 4 son cuatro de 4 y tres
 * de 3 (nunca seis de 4 y uno jugando solo).
 */
export function tamanosDeLosGrupos(jugadores: number, tamano: number): number[] {
  if (jugadores <= 0 || tamano <= 0) return []
  const cuantos = Math.ceil(jugadores / tamano)
  const base = Math.floor(jugadores / cuantos)
  const conUnoMas = jugadores % cuantos
  return Array.from({ length: cuantos }, (_, i) => base + (i < conUnoMas ? 1 : 0))
}

/** Reparte en `cuantos` equipos de ida y vuelta (1-2-3-3-2-1): en parejas, el mejor índice con el más alto. */
function enSerpentina<T>(jugadores: readonly T[], cuantos: number): T[][] {
  const equipos: T[][] = Array.from({ length: cuantos }, () => [])
  jugadores.forEach((j, i) => {
    const vuelta = Math.floor(i / cuantos)
    const pos = i % cuantos
    equipos[vuelta % 2 === 0 ? pos : cuantos - 1 - pos].push(j)
  })
  return equipos
}

const enTandas = <T,>(jugadores: readonly T[], tamanos: readonly number[]): T[][] => {
  let desde = 0
  return tamanos.map((n) => jugadores.slice(desde, (desde += n)))
}

/**
 * Los grupos que faltan para los que aún no tienen. Nunca mueve a quien ya está en uno: ocupa los grupos vacíos en su
 * orden y después crea. En individual, el que llega tarde y solo entra al grupo con menos gente en vez de salir solo.
 */
export function planDeGrupos(
  libres: readonly LibreParaArmar[], existentes: readonly GrupoParaArmar[],
  { tamano, orden, unidad, equipos }: { tamano: number; orden: OrdenDelArmado; unidad: string; equipos: boolean },
): PlanDeGrupos {
  const enOrden = orden === 'indice' ? [...libres].sort(compararParaElCruce) : [...libres]
  if (!equipos && enOrden.length === 1) {
    const conEspacio = existentes.filter((g) => g.jugadores > 0 && g.jugadores < tamano)
      .sort((a, b) => a.jugadores - b.jugadores || a.orden - b.orden)[0]
    if (conEspacio) return { grupos: [{ id: conEspacio.id, nombre: conEspacio.nombre, orden: conEspacio.orden, agregar: [enOrden[0].id] }], fuera: [] }
  }
  let tandas: LibreParaArmar[][]
  let fuera: LibreParaArmar[] = []
  if (equipos) {
    const cuantos = Math.floor(enOrden.length / tamano)
    const entran = enOrden.slice(0, cuantos * tamano)
    fuera = enOrden.slice(cuantos * tamano)
    tandas = orden === 'indice' ? enSerpentina(entran, cuantos) : enTandas(entran, Array(cuantos).fill(tamano))
  } else {
    tandas = enTandas(enOrden, tamanosDeLosGrupos(enOrden.length, tamano))
  }
  const vacios = existentes.filter((g) => g.jugadores === 0).sort((a, b) => a.orden - b.orden)
  const nombres = existentes.map((g) => g.nombre)
  const ordenes = existentes.map((g) => g.orden)
  const grupos = tandas.map((tanda, i): GrupoDelArmado => {
    const agregar = tanda.map((j) => j.id)
    const vacio = vacios[i]
    if (vacio) return { id: vacio.id, nombre: vacio.nombre, orden: vacio.orden, agregar }
    const nombre = equipos && tanda.length === 2
      ? nombreDeLaPareja([tanda[0].nombre, tanda[1].nombre], nombres)
      : nombreDelSiguienteGrupo(nombres, unidad)
    const sitio = ordenDelSiguienteGrupo(ordenes)
    nombres.push(nombre)
    ordenes.push(sitio)
    return { id: null, nombre, orden: sitio, agregar }
  })
  return { grupos, fuera: fuera.map((j) => j.id) }
}

/** Una pareja completa vista para elegir dónde entra el tercero: los números de sus dos jugadores (`indiceParaElCruce`). */
export interface ParejaParaElTrio { id: string; orden: number; indices: ReadonlyArray<number | null> }

/**
 * Scramble de parejas con uno sin pareja: a qué pareja se suma para jugar de a 3 (trio-de-parejas.ts). A la de números
 * más altos (la más débil), para que el tercero equilibre en vez de reforzar a la mejor. Las parejas con alguien sin
 * número van al final (no se sabe cuánto suman); empate, la última. El organizador lo cambia con «Cambiar» si quiere.
 * null si no hay parejas.
 */
export function parejaParaElTrio(parejas: readonly ParejaParaElTrio[]): string | null {
  const suma = (p: ParejaParaElTrio) => (p.indices.every((v) => v != null) ? p.indices.reduce<number>((a, v) => a + (v as number), 0) : null)
  const ordenadas = [...parejas].sort((a, b) => {
    const [sa, sb] = [suma(a), suma(b)]
    if (sa == null || sb == null) return sa == null && sb == null ? b.orden - a.orden : sa == null ? 1 : -1
    return sb - sa || b.orden - a.orden
  })
  return ordenadas[0]?.id ?? null
}
