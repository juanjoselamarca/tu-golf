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

type Unidad = { uno: string; varios: string }

/**
 * Lo que arma la propuesta, dicho UNA vez para la nota de la pantalla (`resumenDeLosEquipos`) y para el aviso de
 * «Usar estos equipos» (`textoDeLosEquiposArmados`):
 *  - `nuevos`: lo que se arma de cero, «2 parejas y un equipo de 3», «un equipo de 3», «4 parejas»; null = nada.
 *  - `sumado`: el tercero que entra a una pareja que YA estaba armada, «Jugador 7 se suma a Pareja 2.». Esa pareja
 *    no se cuenta como armada ahora.
 */
export function loQueSeArma(p: PropuestaDeEquipos, unidad: Unidad): { nuevos: string | null; participio: string; sumado: string | null; conTrioNuevo: boolean } {
  const n = (k: number) => `${k} ${k === 1 ? unidad.uno : unidad.varios}`
  const delTrio = p.equipos.find((e) => e.trio) ?? null
  const destino = delTrio ? p.plan.find((g) => g.id === delTrio.id) : undefined
  // El trío cae en una pareja que ya existía completa: el plan solo le agrega al tercero.
  const aUnaArmada = delTrio != null && destino != null && destino.agregar.length < delTrio.jugadores.length
  const parejas = p.equipos.length - (delTrio ? 1 : 0)
  const conTrioNuevo = delTrio != null && !aUnaArmada
  const nuevos = conTrioNuevo
    ? (parejas === 0 ? `un equipo de ${JUGADORES_DEL_TRIO}` : `${n(parejas)} y un equipo de ${JUGADORES_DEL_TRIO}`)
    : parejas > 0 ? n(parejas) : null
  // Concordancia: «parejas armadas», «grupos armados», «… y un equipo de 3 armados».
  const femenino = unidad.uno === 'pareja' && !conTrioNuevo
  const plural = conTrioNuevo ? parejas > 0 : parejas !== 1
  const participio = `armad${femenino ? 'a' : 'o'}${plural ? 's' : ''}`
  const tercero = delTrio && aUnaArmada ? (p.candidatoAlTrio?.nombre ?? delTrio.jugadores[delTrio.jugadores.length - 1].nombre) : null
  const sumado = delTrio && tercero ? `${tercero} se suma a ${delTrio.nombre}.` : null
  return { nuevos, participio, sumado, conTrioNuevo }
}

/** El aviso de «Usar estos equipos»: lo mismo que dijo la pantalla, en pasado. */
export function textoDeLosEquiposArmados(p: PropuestaDeEquipos, unidad: Unidad, incompleto: boolean): string {
  const { nuevos, participio, sumado } = loQueSeArma(p, unidad)
  const falta = 'Falta alguna hora o quién anota.'
  const partes = [
    nuevos ? `${nuevos[0].toUpperCase()}${nuevos.slice(1)} ${participio}${incompleto ? '.' : ', con hora de salida.'}` : null,
    sumado,
    incompleto ? falta : null,
  ].filter((x): x is string => x != null)
  return partes.join(' ')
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
  const { nuevos, sumado, conTrioNuevo } = loQueSeArma(p, d.unidad)
  const armamos = [
    nuevos ? `Armamos ${nuevos}${conTrioNuevo || sumado ? '.' : ' con su salida.'}` : null,
    sumado,
  ].filter((x): x is string => x != null).join(' ')
  const fuera = p.sinEquipo.length > 0
    ? ` ${unirNombres(p.sinEquipo.map((j) => j.nombre))} ${p.sinEquipo.length === 1 ? 'espera' : 'esperan'} ${d.unidad.uno}.`
    : ''
  return { titulo, detalle: `${armamos}${fuera}` }
}
