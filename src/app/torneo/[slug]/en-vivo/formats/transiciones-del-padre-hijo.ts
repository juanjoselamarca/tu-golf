/**
 * src/app/torneo/[slug]/en-vivo/formats/transiciones-del-padre-hijo.ts
 *
 * Las transiciones del Padre-Hijo en el en vivo (leaderboard por neto de un evento, diseño cerrado por Juanjo el
 * 10-dic-2026; SPEC §1 y `gen-borrador.mjs` → CASOS_PH). Puro: sin React ni DOM. Todo es presentación: ninguna
 * función de acá lanza; si algo sale mal devuelven «nada que mostrar» y la tabla queda igual.
 *
 * - GWI de cada pareja sobre la competencia (`gwiPadreHijo`). Con TODAS las parejas terminadas no hay GWI (null):
 *   la columna desaparece y el empate en el 1º lo resuelve el desempate del torneo (decisión de Juanjo, 10-dic).
 *   Mientras otras juegan, dos parejas terminadas empatadas que la tabla ya desempató no se reparten el empate: se lo
 *   lleva la que va arriba (su lugar en la tabla, `posicionesDeEquipos`), igual que lo muestra la tabla.
 * - Se marca solo la pareja que mejora su posición Y jugó un hoyo más. Alcanzar al líder cuenta como subir; el
 *   líder que queda T1 no; bajar no; subir porque otro bajó tampoco (no jugó). Sin posición antes (no había
 *   jugado) no es «subir».
 * - Tira solo cuando una pareja marcada entra al 1º: «nuevos líderes», o «empatan el liderato» si el 1º queda
 *   compartido. Una corrección del comité (nadie jugó un hoyo más) no marca ni lleva tira, y las cifras saltan.
 * - Campeón (Juanjo 11-dic: «como la de la Ryder»): con todas terminadas (o el torneo cerrado) las del 1º de la tabla
 *   (`liderDeEquipos`, con el desempate del torneo). Se celebra solo cuando la última pareja termina con una jugada.
 */

import type { LiveTeam } from '../types'
import { gwiPadreHijo, type ParejaParaGwi } from '@/golf/stats/gwi-padre-hijo'
import { esPrimerLugar, lugarDeEtiqueta } from '@/golf/core/posiciones'
import { labelResultado } from '@/golf/core/rules'
import { sentidoDelCambio, type Sentido } from '@/lib/en-vivo/transiciones'
import type { JugadaDeLaTira } from '@/components/en-vivo/TiraDeLaJugada'
import { liderDeEquipos, posicionesDeEquipos, type LiderDeEquipos } from '../posiciones-en-vivo'

/** Lo que cambia lo que se ve de la competencia (orden, neto, thru, empate, nombre). */
export function huellaDelPadreHijo(competencia: readonly LiveTeam[]): string {
  return competencia.map((t) => `${t.id}:${t.vs_par}:${t.thru}:${t.clave_empate ?? ''}:${t.gross_vs_par ?? ''}:${t.golpes_jugados ?? ''}:${t.name}`).join('|')
}

/**
 * ¿Ya no queda vuelta por jugar? Ninguna pareja en juego (0 < thru < hoyos) y todas terminadas. Las parejas WD/DQ no
 * llegan acá: `separarEquiposFuera` las saca de `teams` y van al pie (`fuera`). Una pareja que todavía no sale (thru
 * 0) NO está terminada: con salidas escalonadas puede haber parejas con la tarjeta cerrada y otras por salir, y el
 * GWI sigue (no basta con que «alguna terminó»). Sin parejas: no.
 */
export function todasTerminadas(competencia: readonly LiveTeam[], holeCount: number): boolean {
  return competencia.length > 0 && holeCount > 0 && competencia.every((t) => t.thru >= holeCount)
}

/**
 * El neto con que compite la pareja para el GWI, que proyecta cada hoyo que falta EN NETO (`REPARTO_DEL_HOYO_NETO`):
 * el neto por SI de los hoyos jugados, `gross_vs_par − golpes_jugados`. No se lee `vs_par`: en la copa en juego es el
 * neto en vivo (hándicap COMPLETO restado desde el hoyo 1) y contaría dos veces los golpes de los hoyos que faltan;
 * así vale con o sin neto en vivo. Sin salir da 0 (ni bruto ni golpes). null = falta el dato (respuesta vieja en
 * caché): sin GWI, nunca un GWI con el neto de la tabla.
 */
export function netoParaElGwi(t: LiveTeam): number | null {
  const bruto = t.gross_vs_par
  const golpes = t.golpes_jugados
  if (typeof bruto !== 'number' || !Number.isFinite(bruto) || typeof golpes !== 'number' || !Number.isFinite(golpes)) return null
  return bruto - golpes
}

/**
 * GWI (%) por pareja; el lugar de la tabla (`posicionesDeEquipos`, con el desempate del torneo) va como `desempate`
 * de las parejas terminadas. Límite aceptado (decisión CTO, revisión de #1148): si una pareja en juego comparte el vs_par
 * en vivo de terminadas empatadas, el motor no corre el countback de ese grupo (empate provisorio) y la tabla las muestra
 * a todas T1; el GWI sigue a la tabla y reparte en partes iguales entre las T1, aunque entre las terminadas el countback
 * ya estaría decidido. No se desempata acá por otra vía: el GWI nunca contradice la tabla. null = sin columna: torneo cerrado (`cerrado`), todas terminadas, sin parejas, ronda sin hoyos,
 * alguna pareja sin el dato del neto (`netoParaElGwi` null) o dato raro.
 */
export function gwiDelPadreHijoEnVivo(
  competencia: readonly LiveTeam[],
  holeCount: number,
  cerrado = false,
): Record<string, number> | null {
  try {
    if (cerrado || !(holeCount > 0) || competencia.length === 0 || todasTerminadas(competencia, holeCount)) return null
    const lugares = posicionesDeEquipos(competencia)
    const parejas: ParejaParaGwi[] = []
    for (const t of competencia) {
      const neto = netoParaElGwi(t)
      if (neto == null) return null
      const lugar = t.thru >= holeCount ? lugarDeEtiqueta(lugares.get(t.id)) : null
      parejas.push({ id: t.id, neto, hoyosPorJugar: holeCount - t.thru, ...(lugar != null ? { desempate: lugar } : {}) })
    }
    return gwiPadreHijo(parejas)
  } catch {
    return null
  }
}

/**
 * Las parejas campeonas: las del 1º de la tabla cuando ya no queda vuelta (todas terminadas, o el torneo cerrado
 * aunque alguna tarjeta haya quedado incompleta). Más de una = empate que el desempate no resolvió. null mientras se
 * juega, sin nadie que haya jugado, si alguna pareja del 1º no terminó su vuelta (una tarjeta incompleta no es un
 * resultado: no se proclama campeona) o con un dato raro. Nunca lanza.
 */
export function campeonDelPadreHijo(competencia: readonly LiveTeam[], holeCount: number, cerrado = false): LiderDeEquipos | null {
  try {
    if (!(holeCount > 0) || (!cerrado && !todasTerminadas(competencia, holeCount))) return null
    const lider = liderDeEquipos(competencia, 'neto')
    if (!lider) return null
    const primeros = new Set(lider.ids)
    return competencia.every((t) => !primeros.has(t.id) || t.thru >= holeCount) ? lider : null
  } catch {
    return null
  }
}

/**
 * ¿Esta actualización terminó el torneo con una jugada? Antes quedaba vuelta y ahora todas terminaron, y alguna
 * pareja jugó un hoyo más (una corrección del comité que lo cierra no se celebra). Misma competencia en las dos fotos.
 */
export function terminoConUnaJugada(anterior: readonly LiveTeam[], actual: readonly LiveTeam[], holeCount: number): boolean {
  try {
    if (!mismasParejas(anterior, actual)) return false
    if (todasTerminadas(anterior, holeCount) || !todasTerminadas(actual, holeCount)) return false
    const antes = new Map(anterior.map((t) => [t.id, t.thru]))
    return actual.some((t) => t.thru > (antes.get(t.id) ?? Infinity))
  } catch {
    return false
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
