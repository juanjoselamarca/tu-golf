// src/golf/courses/recorridos-del-club.ts
//
// Recorridos de un club para elegirlos al crear un TORNEO (paso «Cancha», pantalla 11 de crear torneo v4).
//
// Un torneo juega una ficha de `courses` con sus 18 hoyos y sus tees: `tournaments` no tiene columna de recorridos.
// FedeGolf publica cada forma de jugar un club como una ficha propia («C.G. Rocas De Santo Domingo - Antigua»,
// «… - Azul - Blanca»), y una ficha de dos nueves ES la combinación: Front 9 = el primer nueve del nombre, Back 9 = el
// segundo. Así que combinar dos nueves en un torneo es elegir la ficha de esa combinación; si FedeGolf no la publica,
// esa combinación no existe para el torneo (no se inventa).
//
// No es el modelo de ronda libre (`tees-de-recorridos.ts`): ahí los recorridos son hijos de 9 h sin tees, combinados
// sin orden, con tees `<color>_<rec>_<rec>` en el padre; ese modelo el motor del torneo no lo lee.

import { clubOficial } from './club-oficial'
import { SEPARADOR_DE_RECORRIDO_RE } from './course-name'
import { courseGenderOf } from './gender-variant'

/** Lo mínimo de una ficha del catálogo para armar los recorridos de su club. */
export interface FichaDelCatalogo {
  id: string
  nombre: string
  fuente?: string | null
  fedegolfClubId?: number | null
  /** `false` = dada de baja: no se ofrece (salvo la ficha ya elegida, que se sigue mostrando como está). */
  activa?: boolean
  /** Recorrido hijo de 9 h (modelo de ronda libre): no es una forma de jugar el club en un torneo. */
  esRecorridoHijo?: boolean
}

/**
 * ¿La ficha se ofrece al armar un torneo? Activa y no recorrido hijo de 9 h (esos son del modelo de ronda libre).
 * Fuente única del paso «Cancha»: la usan `recorridosDelClub` y el atajo de club de `PasoCancha`.
 */
export function seOfreceEnTorneo(f: Pick<FichaDelCatalogo, 'activa' | 'esRecorridoHijo'>): boolean {
  return f.activa !== false && !f.esRecorridoHijo
}

/** Una forma de jugar el club que es una ficha entera («Antigua»), o una combinación que no arma juego de nueves. */
export interface CanchaDelClub {
  nombre: string
  id: string
}

/** Dos nueves jugados en orden, con la ficha FedeGolf que los publica así. */
export interface CombinacionDeNueves {
  ida: string
  vuelta: string
  id: string
}

export type EleccionDeRecorrido =
  | { tipo: 'cancha'; nombre: string }
  | { tipo: 'combinar'; ida: string; vuelta: string }

export interface RecorridosDelClub {
  /** Nombre oficial FedeGolf del club. */
  club: string
  canchas: CanchaDelClub[]
  /** Los nueves que se juegan de ida (Front 9) en alguna combinación, en orden alfabético («Azul», «Blanca», «Roja»). */
  nueves: string[]
  /**
   * Los nueves que se juegan de vuelta (Back 9) en alguna combinación, en orden alfabético. Es la lista de 9 hoyos por
   * el 10. No siempre es igual a `nueves`: con BA, RA, BR y RB, Azul solo se juega de vuelta.
   */
  nuevesDeVuelta: string[]
  combinaciones: CombinacionDeNueves[]
  /** Cuántos recorridos tiene el club para mostrarlo: canchas enteras + nueves («5 recorridos» en Rocas). */
  cuantos: number
  /** Lo que corresponde a la ficha elegida. */
  eleccion: EleccionDeRecorrido
}

/**
 * Los dos nueves de un recorrido de ficha FedeGolf («Azul - Blanca» → ["Azul", "Blanca"]: Front 9 y Back 9), o `null`
 * si el recorrido es una cancha entera («Antigua»). `recorrido` es el de `clubOficial(...).recorrido`, sin el género.
 */
export function nuevesDelRecorrido(recorrido: string): [string, string] | null {
  const partes = recorrido.split(SEPARADOR_DE_RECORRIDO_RE).map((p) => p.trim())
  if (partes.length !== 2 || !partes[0] || !partes[1] || partes[0] === partes[1]) return null
  return [partes[0], partes[1]]
}

const porNombre = (a: string, b: string) => a.localeCompare(b, 'es')

/**
 * Recorridos del club de la ficha `courseId`, o `null` si no hay nada que elegir: la ficha no es FedeGolf con club
 * conocido, no está en el catálogo, o su club tiene una sola forma de jugarse.
 */
export function recorridosDelClub(catalogo: readonly FichaDelCatalogo[], courseId: string | null | undefined): RecorridosDelClub | null {
  const elegida = courseId ? catalogo.find((f) => f.id === courseId) : undefined
  const clubId = elegida?.fedegolfClubId
  if (!elegida || elegida.fuente !== 'fedegolf' || clubId == null) return null

  // Una ficha por recorrido: la de varones si existe (la del torneo, como el selector sin «Varones / Damas»).
  const fichaPorRecorrido = new Map<string, { id: string; esDamas: boolean }>()
  let recorridoElegido: string | null = null
  let club = ''
  for (const f of catalogo) {
    if (f.fuente !== 'fedegolf' || f.fedegolfClubId !== clubId) continue
    if (!seOfreceEnTorneo(f) && f.id !== elegida.id) continue
    const oficial = clubOficial(f.nombre, { clubIdFedegolf: clubId })
    club = oficial.nombre
    const recorrido = oficial.recorrido ?? oficial.nombre
    if (f.id === elegida.id) recorridoElegido = recorrido
    const esDamas = courseGenderOf(f.nombre) === 'F'
    const previa = fichaPorRecorrido.get(recorrido)
    if (!previa || (previa.esDamas && !esDamas)) fichaPorRecorrido.set(recorrido, { id: f.id, esDamas })
  }
  if (fichaPorRecorrido.size < 2 || recorridoElegido == null) return null

  // Las fichas de dos nueves, y si arman un juego limpio: cada nueve en dos combinaciones o más. Marbella publica
  // «Pacifico Norte - Sur» (abreviado): ese «Sur» no es un nueve que se pueda ofrecer suelto.
  const pares: CombinacionDeNueves[] = []
  const usos = new Map<string, number>()
  for (const [recorrido, { id }] of fichaPorRecorrido) {
    const partes = nuevesDelRecorrido(recorrido)
    if (!partes) continue
    pares.push({ ida: partes[0], vuelta: partes[1], id })
    for (const p of partes) usos.set(p, (usos.get(p) ?? 0) + 1)
  }
  const limpio = usos.size >= 2 && [...usos.values()].every((n) => n >= 2)
  const combinaciones = limpio ? pares.sort((a, b) => porNombre(a.ida, b.ida) || porNombre(a.vuelta, b.vuelta)) : []
  const deCombinacion = new Set(combinaciones.map((c) => c.id))

  const canchas = [...fichaPorRecorrido]
    .filter(([, { id }]) => !deCombinacion.has(id))
    .map(([nombre, { id }]) => ({ nombre, id }))
    .sort((a, b) => porNombre(a.nombre, b.nombre))
  const nueves = [...new Set(combinaciones.map((c) => c.ida))].sort(porNombre)
  const nuevesDeVuelta = [...new Set(combinaciones.map((c) => c.vuelta))].sort(porNombre)

  const combo = combinaciones.find((c) => c.id === fichaPorRecorrido.get(recorridoElegido!)?.id)
  const eleccion: EleccionDeRecorrido = combo
    ? { tipo: 'combinar', ida: combo.ida, vuelta: combo.vuelta }
    : { tipo: 'cancha', nombre: recorridoElegido }

  const cuantos = canchas.length + todosLosNueves({ nueves, nuevesDeVuelta }).length
  return { club, canchas, nueves, nuevesDeVuelta, combinaciones, cuantos, eleccion }
}

/** La ficha que juega `ida` y después `vuelta`, si FedeGolf la publica. */
export function combinacion(r: RecorridosDelClub, ida: string, vuelta: string): CombinacionDeNueves | null {
  return r.combinaciones.find((c) => c.ida === ida && c.vuelta === vuelta) ?? null
}

/** ¿Se puede jugar `vuelta` como Back 9 después de `ida`? Solo si existe la ficha de esa combinación. */
export function vueltaPosible(r: RecorridosDelClub, ida: string, vuelta: string): boolean {
  return combinacion(r, ida, vuelta) != null
}

/** Todos los nueves del club, de ida o de vuelta, en orden alfabético (los recorridos de nueve que tiene). */
export function todosLosNueves(r: Pick<RecorridosDelClub, 'nueves' | 'nuevesDeVuelta'>): string[] {
  return [...new Set([...r.nueves, ...r.nuevesDeVuelta])].sort(porNombre)
}

/** Al tocar «Combinar» desde una cancha entera: la primera combinación (Front 9 y Back 9 en orden alfabético). */
export function combinacionAlCombinar(r: RecorridosDelClub): CombinacionDeNueves | null {
  return r.combinaciones[0] ?? null
}

/** Al cambiar el Front 9: se conserva el Back 9 si esa combinación existe; si no, la primera que sí. */
export function combinacionAlCambiarIda(r: RecorridosDelClub, ida: string, vueltaActual: string | null): CombinacionDeNueves | null {
  return (vueltaActual ? combinacion(r, ida, vueltaActual) : null) ?? r.combinaciones.find((c) => c.ida === ida) ?? null
}

/**
 * Al cambiar el Back 9 que se juega solo (9 hoyos por el 10 en «Editar torneo»): se conserva el Front 9 si esa
 * combinación existe; si no, la primera que juega `vuelta` de vuelta.
 */
export function combinacionAlCambiarVuelta(r: RecorridosDelClub, vuelta: string, idaActual: string | null): CombinacionDeNueves | null {
  return (idaActual ? combinacion(r, idaActual, vuelta) : null) ?? r.combinaciones.find((c) => c.vuelta === vuelta) ?? null
}
