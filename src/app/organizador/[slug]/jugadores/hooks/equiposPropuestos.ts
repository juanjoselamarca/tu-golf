// hooks/equiposPropuestos.ts
//
// Lo que dice cada equipo de la propuesta (pantalla 12 del diseño v4): su nombre, sus jugadores, su salida, quién anota
// y su HCP. Puro: el HCP es el del servidor (la cuenta del inicio, `useHandicapDeEquiposPropuestos`), nunca recalculado
// acá; la salida y el anotador, los de `propuestaDeEquipos`.

import { formatearHandicap } from '@/golf/handicap-index-range'
import { JUGADORES_DEL_TRIO } from '@/golf/torneo/trio-de-parejas'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'
import { tituloDelCierre, textoDelAnotador, type ContextoDeLaPropuesta } from './matchesPropuestos'
import type { PropuestaDeEquipos } from './propuestaDeEquipos'
import type { HcpDeLosEquipos } from './useHandicapDeEquiposPropuestos'

/** La cifra de un equipo cuyo HCP no se puede calcular (falta un tee o un índice) o no se pudo leer. */
export const SIN_CIFRA = '—'

export interface FilaDelEquipoPropuesto {
  id: string
  nombre: string
  /** «Jugador 1 y Jugador 2». */
  jugadores: string
  hora: string | null
  /** «Anota: Jugador 1», «Anota: tú» o «Sin anotador». */
  anota: string
  /** El HCP del equipo ya formateado; `SIN_CIFRA` = no se puede calcular (o no se pudo leer); '' = todavía se lee. */
  cifra: string
  /** El equipo de 3 de un scramble de parejas: lleva la marca «· de 3». */
  trio: boolean
}

export function filasDeLosEquipos(
  p: PropuestaDeEquipos,
  hcp: HcpDeLosEquipos,
  c: Pick<ContextoDeLaPropuesta, 'nombreDeCuenta' | 'organizerId'>,
): FilaDelEquipoPropuesto[] {
  return p.equipos.map((e, i) => {
    const valor = hcp.estado === 'listo' ? hcp.valores[i] : null
    return {
      id: e.id,
      nombre: e.nombre,
      jugadores: unirNombres(e.jugadores.map((j) => j.nombre)),
      hora: e.hora,
      anota: textoDelAnotador(e.anotadorUserId, c),
      cifra: hcp.estado === 'leyendo' ? '' : valor != null ? formatearHandicap(valor) : SIN_CIFRA,
      trio: e.trio,
    }
  })
}

/**
 * La nota de arriba. Con la pregunta del trío pendiente, la del mockup en rojo (`AvisoDelTrio`, la pantalla la pinta);
 * si no, «Cerró la inscripción: 8 de 8.» y qué se arma: «Armamos 4 parejas con su salida.», «Armamos 2 parejas y un
 * equipo de 3.» o, si espera, «Armamos 3 parejas. Jugador 7 espera pareja.».
 */
export function resumenDeLosEquipos(
  p: PropuestaDeEquipos,
  d: { inscripcionCerrada: boolean; aprobados: number; cupo: number | null; unidad: { uno: string; varios: string } },
): { titulo: string; detalle: string } {
  const titulo = tituloDelCierre(d)
  const n = (k: number) => `${k} ${k === 1 ? d.unidad.uno : d.unidad.varios}`
  const trio = p.equipos.some((e) => e.trio)
  const parejas = p.equipos.length - (trio ? 1 : 0)
  const armamos = !trio ? `Armamos ${n(parejas)} con su salida.`
    : parejas === 0 ? `Armamos un equipo de ${JUGADORES_DEL_TRIO}.`
      : `Armamos ${n(parejas)} y un equipo de ${JUGADORES_DEL_TRIO}.`
  const fuera = p.sinEquipo.length > 0
    ? ` ${unirNombres(p.sinEquipo.map((j) => j.nombre))} ${p.sinEquipo.length === 1 ? 'espera' : 'esperan'} ${d.unidad.uno}.`
    : ''
  return { titulo, detalle: `${armamos}${fuera}` }
}
