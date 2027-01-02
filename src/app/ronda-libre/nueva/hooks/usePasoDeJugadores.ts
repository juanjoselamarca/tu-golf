'use client'

import { ID_DEL_CREADOR } from './equipos-del-formulario'
import { avisosDeIndice } from './avisos-de-indice'
import type { Vista } from './navegacion-de-nueva-ronda'
import { useAgregarJugadores } from './useAgregarJugadores'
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
  /** `null` = tiene que elegirlo. */
  tee: string | null
  /** Solo los invitados: a quien tiene cuenta la ronda le llega en la app. */
  telefono: string | null
}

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

  // Equipos, Timba y Skins necesitan más que una lista (repartir, parejas, reglas): son la etapa 6 del plan. Hasta entonces
  // este paso no deja crearlos, en vez de crear algo a medias.
  const disponible = !form.esFormatoDeEquipo && nueva.juego === null
  // «Cada uno la suya»: los demás se unen por el enlace. Los que ya se escribieron no viajan (`rivalesEnJuego`), así que
  // tampoco se muestran ni se puede agregar a nadie; quedan guardados por si vuelve a «La llevo yo».
  const cadaUnoLaSuya = form.preguntaQuienAnota && !form.anotaPorTodos
  const puedeSumar = disponible && !cadaUnoLaSuya

  const lista: JugadorDelPaso2[] = jugadores.map(j => {
    const rival = form.rivales.find(r => r.id === j.id)
    return {
      id: j.id, nombre: j.nombre, esCreador: j.esCreador, conCuenta: !j.esInvitado,
      genero: j.esCreador ? creador.genero : rival?.genero ?? null,
      indice: j.indicePropio, hcpManual: j.hcpManual, hcp: nueva.hcpMostrado(j),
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

  return {
    disponible, lista, cadaUnoLaSuya, agregar,
    avisos: avisosDeIndice({ formato: nueva.formatoQueViaja, modo: form.modo, jugadores }),
    /** «Tarjeta» se elige mientras haya a quién anotarle; en «Cada uno la suya» sigue a la vista para poder volver. */
    eligeTarjeta: disponible && form.preguntaQuienAnota && (form.hayGente || cadaUnoLaSuya),
    /** El jugador de la ficha abierta; `null` si ya no está en la ronda. */
    enFicha: lista.find(j => j.id === enFicha) ?? null,
    elegirFicha: setEnFicha,
    cambiarJugador, quitarJugador,
    /** Para la navegación, que pregunta en el mismo toque en que se eligió a quién mostrar. */
    hayFicha: () => disponible && lista.some(j => j.id === leerEnFicha()),
    puedeEstar: (vista: Vista) => {
      if (vista === 'agregar') return agregar.cupo > 0
      if (vista === 'ficha') return agregar.cupo > 0 && agregar.hayInvitado()
      return true
    },
  }
}

export type PasoDeJugadores = ReturnType<typeof usePasoDeJugadores>
