/**
 * src/app/torneo/[slug]/en-vivo/formats/transiciones-del-padre-hijo.ts
 *
 * Las transiciones del Padre-Hijo en el en vivo (leaderboard por neto de un evento, diseño cerrado por Juanjo el
 * 10-dic-2026; SPEC §1 y `gen-borrador.mjs` → CASOS_PH). Puro: sin React ni DOM. Todo es presentación: ninguna
 * función de acá lanza; si algo sale mal devuelven «nada que mostrar» y la tabla queda igual.
 *
 * - GWI de cada pareja sobre la competencia (`gwiPadreHijo`). Con TODAS las parejas terminadas no hay GWI (null):
 *   la columna desaparece y el empate en el 1º lo resuelve el desempate del torneo (decisión de Juanjo, 10-dic).
 * - Se marca solo la pareja que mejora su posición Y jugó un hoyo más. Alcanzar al líder cuenta como subir; el
 *   líder que queda T1 no; bajar no; subir porque otro bajó tampoco (no jugó). Sin posición antes (no había
 *   jugado) no es «subir».
 * - Tira solo cuando una pareja marcada entra al 1º: «nuevos líderes», o «empatan el liderato» si el 1º queda
 *   compartido. Una corrección del comité (nadie jugó un hoyo más) no marca ni lleva tira, y las cifras saltan.
 */

import type { LiveTeam } from '../types'
import { gwiPadreHijo } from '@/golf/stats/gwi-padre-hijo'
import { esPrimerLugar, lugarDeEtiqueta } from '@/golf/core/posiciones'
import { labelResultado } from '@/golf/core/rules'
import { sentidoDelCambio, type Sentido } from '@/lib/en-vivo/transiciones'
import type { JugadaDeLaTira } from '@/components/en-vivo/TiraDeLaJugada'
import { posicionesDeEquipos } from '../posiciones-en-vivo'

/** Lo que cambia lo que se ve de la competencia (orden, neto, thru, empate, nombre). */
export function huellaDelPadreHijo(competencia: readonly LiveTeam[]): string {
  return competencia.map((t) => `${t.id}:${t.vs_par}:${t.thru}:${t.clave_empate ?? ''}:${t.name}`).join('|')
}

/** ¿Todas las parejas terminaron la ronda? (sin parejas: no). */
export function todasTerminadas(competencia: readonly LiveTeam[], holeCount: number): boolean {
  return competencia.length > 0 && holeCount > 0 && competencia.every((t) => t.thru >= holeCount)
}

/** GWI (%) por pareja; null = no se muestra (sin parejas, ronda sin hoyos, todas terminadas o dato raro). */
export function gwiDelPadreHijoEnVivo(competencia: readonly LiveTeam[], holeCount: number): Record<string, number> | null {
  try {
    if (!(holeCount > 0) || competencia.length === 0 || todasTerminadas(competencia, holeCount)) return null
    return gwiPadreHijo(competencia.map((t) => ({ id: t.id, neto: t.vs_par, hoyosPorJugar: holeCount - t.thru })))
  } catch {
    return null
  }
}

/** Las mismas parejas en las dos fotos (si no, cambió la competencia: categoría, alta o baja; nada se compara). */
export function mismasParejas(a: readonly LiveTeam[], b: readonly LiveTeam[]): boolean {
  if (a.length !== b.length) return false
  const ids = new Set(a.map((t) => t.id))
  return b.every((t) => ids.has(t.id))
}

/** Flecha de cada GWI respecto de la foto anterior (▲ / ▼ / nada). */
export function flechasDelGwi(antes: Record<string, number> | null, ahora: Record<string, number> | null): Record<string, Sentido> {
  const res: Record<string, Sentido> = {}
  if (!ahora) return res
  for (const id of Object.keys(ahora)) res[id] = sentidoDelCambio(antes?.[id], ahora[id])
  return res
}

export interface TransicionDelPadreHijo {
  /** Parejas que se marcan (fila dorada, neto enmarcado, nombre en 700). */
  marcadas: ReadonlySet<string>
  /** Tira de la jugada (solo cambio de líder). */
  jugadas: JugadaDeLaTira[]
  /** Nadie jugó un hoyo más: corrección del comité (las cifras saltan, sin marca ni tira). */
  correccion: boolean
}

export const SIN_TRANSICION: TransicionDelPadreHijo = { marcadas: new Set(), jugadas: [], correccion: false }

/** Qué se anima entre dos fotos de la misma competencia. Nunca lanza. */
export function transicionDelPadreHijo(anterior: readonly LiveTeam[], actual: readonly LiveTeam[]): TransicionDelPadreHijo {
  try {
    if (!mismasParejas(anterior, actual)) return SIN_TRANSICION
    const antes = new Map(anterior.map((t) => [t.id, t]))
    const posAntes = posicionesDeEquipos(anterior)
    const posAhora = posicionesDeEquipos(actual)
    const jugaron = actual.filter((t) => t.thru > (antes.get(t.id)?.thru ?? Infinity))
    if (jugaron.length === 0) return { ...SIN_TRANSICION, correccion: true }

    const marcadas = new Set<string>()
    for (const t of jugaron) {
      const lugarAntes = lugarDeEtiqueta(posAntes.get(t.id))
      const lugarAhora = lugarDeEtiqueta(posAhora.get(t.id))
      if (lugarAntes != null && lugarAhora != null && lugarAhora < lugarAntes) marcadas.add(t.id)
    }

    const lideresAhora = actual.filter((t) => esPrimerLugar(posAhora.get(t.id)))
    const empate = lideresAhora.length > 1
    const jugadas: JugadaDeLaTira[] = lideresAhora
      .filter((t) => marcadas.has(t.id) && !esPrimerLugar(posAntes.get(t.id)))
      .map((t) => {
        const hoyo = hoyoNuevo(antes.get(t.id)!, t)
        return {
          id: t.id,
          texto: `${t.name}${hoyo ? `, ${hoyo}` : ''} · ${empate ? 'empatan el liderato' : 'nuevos líderes'}`,
          color: 'var(--trofeo)',
        }
      })
    return { marcadas, jugadas, correccion: false }
  } catch {
    return SIN_TRANSICION
  }
}

/** «eagle en el 16»: el único hoyo que se anotó entre las dos fotos, con su bruto. Más de uno (o ninguno): null. */
function hoyoNuevo(antes: LiveTeam, ahora: LiveTeam): string | null {
  const jugadosAntes = new Set((antes.hoyos ?? []).filter((h) => h.gross != null).map((h) => h.numero))
  const nuevos = (ahora.hoyos ?? []).filter((h) => h.gross != null && !jugadosAntes.has(h.numero))
  if (nuevos.length !== 1) return null
  const h = nuevos[0]
  if (!Number.isFinite(h.gross) || !Number.isFinite(h.par) || h.par <= 0) return null
  return `${labelResultado((h.gross as number) - h.par)} en el ${h.numero}`
}
