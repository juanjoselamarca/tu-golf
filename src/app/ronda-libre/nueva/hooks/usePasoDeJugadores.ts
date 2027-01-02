'use client'

import { esIndiceDeHandicapValido } from '@/golf/handicap-index-range'
import { TITULO_CARTA_DE_DAMAS } from '@/golf/ronda-libre/neto-sin-tee'
import { ID_DEL_CREADOR } from './equipos-del-formulario'
import { avisosDeIndice, ctaSinRepetir, frenaElIndice } from './avisos-de-indice'
import { TEES_SIN_CARGAR } from './bloqueo-de-nueva-ronda'
import { dondeSeResuelve } from './donde-se-resuelve'
import type { Vista } from './navegacion-de-nueva-ronda'
import { useAgregarJugadores } from './useAgregarJugadores'
import { ctaConHuecos, useEquiposDelPaso2 } from './useEquiposDelPaso2'
import { useEstadoAlDia } from './useEstadoAlDia'
import type { NuevaRonda } from './useNuevaRonda'

/** Un jugador como lo dibujan la lista y su ficha: el creador, un rival o el invitado que se está agregando. */
export interface JugadorDelPaso2 {
  id: string
  nombre: string
  esCreador: boolean
  conCuenta: boolean
  genero: string | null
  /** Su índice propio, no el que resulta de un HCP a mano. */
  indice: number | null
  hcpManual: number | null
  /** El HCP que se muestra, a 18 hoyos; `null` = sin índice, sin tee o todavía cargando. */
  hcp: number | null
  /** La carta no publica un tee suyo: en neto no tiene HCP, y un índice no se lo daría. */
  sinHcp: boolean
  /** `null` = tiene que elegirlo. */
  tee: string | null
  /** Solo los invitados: a quien tiene cuenta la ronda le llega en la app. */
  telefono: string | null
}

/**
 * Su índice está fuera de rango y frena la ronda, también en gross. En neto, con un HCP a mano no se juega con él; en gross el
 * HCP a mano no cuenta.
 */
export const tieneMalElIndice = ({ indice, hcpManual }: Pick<JugadorDelPaso2, 'indice' | 'hcpManual'>, neto: boolean): boolean =>
  indice != null && !esIndiceDeHandicapValido(indice) && !(neto && hcpManual != null)

/** Lo que cambia su ficha. Cada campo es opcional: se aplica solo el que viene. */
export interface CambioDeJugador {
  nombre?: string
  indice?: number | null
  hcpManual?: number | null
  tee?: string
  telefono?: string
}

/**
 * El paso 2 de la pantalla de dos pasos: quiénes van, qué falta de cada uno, la ficha abierta y el agregar. No tiene reglas
 * propias: las lee y las escribe en `useNuevaRonda`.
 */
export function usePasoDeJugadores(nueva: NuevaRonda) {
  const { creador, form, jugadores } = nueva
  const [enFicha, setEnFicha, leerEnFicha] = useEstadoAlDia<string | null>(null)

  // «Solo equipos»: van los equipos con el HCP del club, sin jugadores.
  const { soloEquipos } = nueva.club
  // «Cada uno la suya»: los demás se unen por el enlace. Los que ya se escribieron no viajan (`rivalesEnJuego`), así que
  // tampoco se muestran ni se puede agregar a nadie; quedan guardados por si vuelve a «La llevo yo». Por equipos no existe.
  const cadaUnoLaSuya = form.preguntaQuienAnota && !form.anotaPorTodos
  const puedeSumar = !soloEquipos && !cadaUnoLaSuya

  const lista: JugadorDelPaso2[] = jugadores.map(j => {
    const rival = form.rivales.find(r => r.id === j.id)
    return {
      id: j.id, nombre: j.nombre, esCreador: j.esCreador, conCuenta: !j.esInvitado,
      genero: j.esCreador ? creador.genero : rival?.genero ?? null,
      indice: j.indicePropio, hcpManual: j.hcpManual, hcp: nueva.hcpMostrado(j), sinHcp: nueva.sinHcp(j),
      tee: j.tees || null, telefono: j.esInvitado ? j.telefono : null,
    }
  })

  const cambiarJugador = (id: string, c: CambioDeJugador) => {
    if (c.hcpManual !== undefined) form.ponerHcpManual(id, c.hcpManual)
    if (id === ID_DEL_CREADOR) {
      if (c.indice !== undefined) creador.setIndice(c.indice)
      if (c.tee !== undefined) nueva.cambiarTeeDelCreador(c.tee)
      return
    }
    const idx = form.rivales.findIndex(r => r.id === id)
    if (idx < 0) return
    if (c.nombre !== undefined) form.actualizarRival(idx, 'nombre', c.nombre)
    if (c.indice !== undefined) form.actualizarRival(idx, 'handicap', c.indice)
    if (c.tee !== undefined) form.actualizarRival(idx, 'tees', c.tee)
    if (c.telefono !== undefined) form.actualizarRival(idx, 'telefono', c.telefono)
  }

  const quitarJugador = (id: string) => {
    const idx = form.rivales.findIndex(r => r.id === id)
    if (idx >= 0) form.quitarRival(idx)
  }

  const agregar = useAgregarJugadores({ nueva, puedeSumar })
  const porEquipos = useEquiposDelPaso2(nueva, lista)
  // Con alguien sin tee en la carta, o sin los tees, poner un índice no destraba nada: el botón dice lo que sí.
  const ronda = { formato: nueva.formatoQueViaja, modo: form.modo, jugadores: jugadores.map(j => ({ ...j, sinHcp: nueva.sinHcp(j) })) }
  const frenaLaCarta = nueva.cta.problema === TEES_SIN_CARGAR || nueva.cta.problema?.titulo === TITULO_CARTA_DE_DAMAS
  const avisos = soloEquipos || frenaLaCarta ? [] : avisosDeIndice(ronda)
  const conHuecos = ctaConHuecos(nueva.cta, porEquipos.equipos)
  const cta = ctaSinRepetir(conHuecos, !soloEquipos && frenaElIndice(ronda), nueva.reintentar != null)

  return {
    lista, cadaUnoLaSuya, agregar, porEquipos, avisos,
    cta,
    /** Lo que abre el botón cuando nombra una falta; en «Solo equipos» todo se escribe ahí mismo. */
    seResuelve: soloEquipos ? null : dondeSeResuelve({
      cta, neto: form.modo === 'neto', formato: nueva.formatoQueViaja, lista, faltaGente: conHuecos !== nueva.cta, cupo: agregar.cupo, hcpPorRevisar: nueva.hcpPorRevisar,
    }),
    /**
     * «Tarjeta» se elige mientras haya a quién anotarle; en «Cada uno la suya» sigue a la vista para poder volver. Timba y Skins
     * la lleva uno solo (sus puntos van por jugador): al elegirlos queda «La llevo yo» y no hay otra que ofrecer.
     */
    eligeTarjeta: form.preguntaQuienAnota && (cadaUnoLaSuya || (form.hayGente && nueva.juego === null)),
    /** El jugador de la ficha abierta; `null` si ya no está en la ronda. */
    enFicha: lista.find(j => j.id === enFicha) ?? null,
    elegirFicha: setEnFicha,
    cambiarJugador, quitarJugador,
    /** Para la navegación, que pregunta en el mismo toque en que se eligió a quién mostrar. */
    hayFicha: () => !soloEquipos && lista.some(j => j.id === leerEnFicha()),
    puedeEstar: (vista: Vista) => {
      if (vista === 'agregar') return agregar.cupo > 0
      if (vista === 'ficha') return agregar.cupo > 0 && agregar.hayInvitado()
      return true
    },
  }
}

export type PasoDeJugadores = ReturnType<typeof usePasoDeJugadores>
