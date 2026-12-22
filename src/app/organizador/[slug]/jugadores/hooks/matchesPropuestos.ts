// hooks/matchesPropuestos.ts
//
// Lo que dice cada match de la propuesta (pantalla 7 del diseño v4): la salida, el HCP de cada jugador, quién recibe
// golpes y quién anota. Puro: nada se calcula acá. Los golpes son los del motor (`ventajaDelMatch` sobre el HCP de juego
// de `useHcpDeJuegoDelMatch`, la misma cadena de la tarjeta); el tee que falta, el de `idsSinTee`.

import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { formatearHandicap } from '@/golf/handicap-index-range'
import type { MatchPropuesto } from '@/golf/torneo/armado-de-matches'
import { ventajaDelMatch } from '@/golf/torneo/ventaja-del-match'
import type { HcpDeJuegoDelMatch } from './useHcpDeJuegoDelMatch'

export interface JugadorDeLaFila {
  id: string
  nombre: string
  lado: LadoDeCopa | null
  /** El número de la columna, ya formateado («9», «+2»: `formatearHandicap`); «—» = falta su tee o su índice; '' = todavía se lee. */
  cifra: string
}

export interface LineaDelMatch {
  texto: string
  /** recibe = dorado; falta = rojo; neutro = gris. */
  tono: 'recibe' | 'falta' | 'neutro'
}

export interface FilaDelMatchPropuesto {
  /** El id del match («nuevo:<n>» si todavía no existe): la key de la fila. */
  id: string
  nombre: string
  hora: string | null
  jugadores: JugadorDeLaFila[]
  linea: LineaDelMatch | null
  /** «Anota: Jugador 1», «Anota: tú» o «Sin anotador». */
  anota: string
}

export interface ContextoDeLaPropuesta {
  /** HCP de juego del match (match play neto WHS); null = no aplica: la columna muestra el índice/HCP inscrito. */
  hcpDeJuego: HcpDeJuegoDelMatch | null
  /** Aprobados sin tee (`idsSinTee`); en gross (`sinTeeSoloInforma`), vacío: no falta nada. */
  sinTee: ReadonlySet<string>
  /** Sin HCP de juego: el número inscrito ya formateado (`presentacionHandicapInscrito`); null = no tiene. */
  numeroInscrito: (playerId: string) => string | null
  /** Cuenta → nombre del inscrito aprobado con esa cuenta. */
  nombreDeCuenta: (userId: string) => string | null
  organizerId: string | null | undefined
}

function lineaDelMatch(m: MatchPropuesto, c: ContextoDeLaPropuesta): LineaDelMatch | null {
  if (m.jugadores.length < 2) return { texto: 'Falta su rival', tono: 'falta' }
  const sinTee = m.jugadores.find((j) => c.sinTee.has(j.id))
  if (sinTee) return { texto: `Falta el tee de ${sinTee.nombre}`, tono: 'falta' }
  if (!c.hcpDeJuego || m.jugadores.length !== 2) return null
  const [a, b] = m.jugadores.map((j) => c.hcpDeJuego?.(j.id) ?? null)
  if (!a || !b) return null
  const sinIndice = a.sinIndice ? m.jugadores[0] : b.sinIndice ? m.jugadores[1] : null
  if (sinIndice) return { texto: `Falta el índice de ${sinIndice.nombre}`, tono: 'falta' }
  const v = ventajaDelMatch(a.hcp, b.hcp)
  if (!v) return null
  if (v.recibe == null) return { texto: 'Sin golpes', tono: 'neutro' }
  const quien = m.jugadores[v.recibe === 'a' ? 0 : 1]
  return { texto: `${quien.nombre} recibe ${v.golpes}`, tono: 'recibe' }
}

/** «Anota: Jugador 1», «Anota: tú», «Anota: otra cuenta» o «Sin anotador». Lo usan los matches y los equipos propuestos. */
export function textoDelAnotador(userId: string | null, c: Pick<ContextoDeLaPropuesta, 'nombreDeCuenta' | 'organizerId'>): string {
  if (!userId) return 'Sin anotador'
  const nombre = c.nombreDeCuenta(userId)
  if (nombre) return `Anota: ${nombre}`
  return userId === c.organizerId ? 'Anota: tú' : 'Anota: otra cuenta'
}

function hcpDeLaColumna(id: string, c: ContextoDeLaPropuesta): string {
  if (c.sinTee.has(id)) return '—'
  if (!c.hcpDeJuego) return c.numeroInscrito(id) ?? '—'
  const dato = c.hcpDeJuego(id)
  if (!dato) return ''
  return dato.sinIndice ? '—' : formatearHandicap(dato.hcp)
}

export function filasDeLaPropuesta(matches: readonly MatchPropuesto[], c: ContextoDeLaPropuesta): FilaDelMatchPropuesto[] {
  return matches.map((m) => ({
    id: m.id,
    nombre: m.nombre,
    hora: m.hora,
    jugadores: m.jugadores.map((j) => ({ id: j.id, nombre: j.nombre, lado: j.lado, cifra: hcpDeLaColumna(j.id, c) })),
    linea: lineaDelMatch(m, c),
    anota: textoDelAnotador(m.anotadorUserId, c),
  }))
}

/**
 * La tarjeta de arriba: «Cerró la inscripción: 12 de 12.» (o «12 inscritos.» si los inscribe el comité) y «Armamos 6
 * matches, Team Jr. contra Team Sr., con HCP parecido.»
 */
export function resumenDeLaPropuesta(d: {
  inscripcionCerrada: boolean; aprobados: number; cupo: number | null; matches: number; equipos: [string, string]
}): { titulo: string; detalle: string } {
  const titulo = tituloDelCierre(d)
  const n = `${d.matches} ${d.matches === 1 ? 'match' : 'matches'}`
  return { titulo, detalle: `Armamos ${n}, ${d.equipos[0]} contra ${d.equipos[1]}, con HCP parecido.` }
}

/** «Cerró la inscripción: 12 de 12.» o, si los inscribe el comité, «12 inscritos.»: la cabeza de las dos propuestas. */
export function tituloDelCierre(d: { inscripcionCerrada: boolean; aprobados: number; cupo: number | null }): string {
  return d.inscripcionCerrada
    ? `Cerró la inscripción: ${d.aprobados}${d.cupo != null ? ` de ${d.cupo}` : ''}.`
    : `${d.aprobados} ${d.aprobados === 1 ? 'inscrito' : 'inscritos'}.`
}
