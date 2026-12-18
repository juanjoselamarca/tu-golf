// hooks/equiposPropuestos.ts
//
// Lo que dice cada equipo de la propuesta (pantalla 12 del diseño v4): su nombre, sus jugadores, su salida, quién anota
// y su HCP. Puro: el HCP es el del servidor (la cuenta del inicio, `useHandicapDeEquiposPropuestos`), nunca recalculado
// acá; la salida y el anotador, los de `propuestaDeEquipos`.

import { formatearHandicap } from '@/golf/handicap-index-range'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'
import { tituloDelCierre, textoDelAnotador, type ContextoDeLaPropuesta } from './matchesPropuestos'
import type { PropuestaDeEquipos } from './propuestaDeEquipos'
import type { HcpDeLosEquipos } from './useHandicapDeEquiposPropuestos'

export interface FilaDelEquipoPropuesto {
  id: string
  nombre: string
  /** «Jugador 1 y Jugador 2». */
  jugadores: string
  hora: string | null
  /** «Anota: Jugador 1», «Anota: tú» o «Sin anotador». */
  anota: string
  /** El HCP del equipo ya formateado; «—» = no se puede calcular (o no se pudo leer); '' = todavía se lee. */
  cifra: string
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
      cifra: hcp.estado === 'leyendo' ? '' : valor != null ? formatearHandicap(valor) : '—',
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
  const armamos = trio ? `Armamos ${n(p.equipos.length - 1)} y un equipo de 3.` : `Armamos ${n(p.equipos.length)} con su salida.`
  const fuera = p.sinEquipo.length > 0
    ? ` ${unirNombres(p.sinEquipo.map((j) => j.nombre))} ${p.sinEquipo.length === 1 ? 'espera' : 'esperan'} ${d.unidad.uno}.`
    : ''
  return { titulo, detalle: `${armamos}${fuera}` }
}
