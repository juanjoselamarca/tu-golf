'use client'

import { useState } from 'react'
import type { ModoJuego } from '@/golf/core/rules'
import type { ConfigJuego } from '@/golf/formats/personalizado'
import {
  MENSAJE_TIMBA_UN_CELULAR, TITULO_REVISA_EL_JUEGO, prepararJuegoDeRondaNueva,
} from '@/golf/ronda-libre/juego-de-ronda-nueva'
import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { TIMBA_LIBRE_ABIERTA } from '@/lib/auth/timba-libre-abierta'
import { problemaPorNombresQueFaltan } from './useFormularioDeRonda'
import {
  configParaEnviar, problemaDeLaTimba, timbaDePlantilla, type JugadorDeLaTimba, type TimbaDelFormulario,
} from './timba-del-formulario'

/** Plantilla con la que abre "elegir el juego" (la primera del catálogo, como en la maqueta). */
export const PLANTILLA_INICIAL = 'colombiana' as const

/**
 * Lo que pide la Timba para crearse, con la MISMA función que corre la API (`prepararJuegoDeRondaNueva`):
 * cancha del catálogo, validador canónico y modo del juego = modo de la ronda. Si pasa acá, pasa allá.
 */
export function problemaParaCrearLaTimba(
  timba: TimbaDelFormulario, jugadores: readonly JugadorDeLaTimba[], holes: number, modo: ModoJuego, courseId: string | null,
  adminMode: boolean,
): ProblemaDeLaRonda | null {
  const r = prepararJuegoDeRondaNueva({
    reglasJuego: configParaEnviar(timba, jugadores.map(j => j.id), modo),
    modoDeLaRonda: modo,
    jugadores,
    holes,
    courseId,
    adminMode,
    nuevoId: () => '',
  })
  if (r.ok) return null
  const soloFaltanLasParejas = adminMode && !!courseId && !problemaDeLaTimba(timba, jugadores, holes, modo, { conParejas: false })
  return { titulo: soloFaltanLasParejas ? TITULO_SIN_PAREJAS[timba.config.unidad] ?? TITULO_REVISA_EL_JUEGO : TITULO_REVISA_EL_JUEGO, detalle: r.error }
}

/** Con todo lo demás listo, el título dice lo que falta tocar. */
const TITULO_SIN_PAREJAS: Partial<Record<ConfigJuego['unidad'], string>> = { parejas_rotativas: 'Falta sortear', parejas_fijas: 'Falta tu pareja' }

/** Lo que frena mientras se arma la lista de jugadores: todo menos las parejas, que se eligen en la sección de la Timba. */
export function problemaDeLaTimbaEnJugadores(
  timba: TimbaDelFormulario, jugadores: readonly JugadorDeLaTimba[], holes: number, modo: ModoJuego, courseId: string | null,
  adminMode: boolean, filasSinNombre = 0,
): ProblemaDeLaRonda | null {
  // Mismos textos que la API (prepararJuegoDeRondaNueva): un solo celular, y sin cancha del catálogo no hay par por hoyo.
  if (!adminMode) return { titulo: TITULO_REVISA_EL_JUEGO, detalle: MENSAJE_TIMBA_UN_CELULAR }
  // Una fila sin nombre no cuenta como jugador: sin este aviso el usuario ve 4 tarjetas y lee "es para 4".
  const faltaNombre = problemaPorNombresQueFaltan(filasSinNombre)
  if (faltaNombre) return faltaNombre
  if (!courseId) return problemaParaCrearLaTimba(timba, jugadores, holes, modo, courseId, adminMode)
  return problemaDeLaTimba(timba, jugadores, holes, modo, { conParejas: false })
}

/**
 * Timba libre en el asistente. Solo existe si la regla única (`puedeCrearJuegoPersonalizado`, vía la API: `permiso`,
 * de `usePermisoDeJuegoPersonalizado`) y el interruptor `TIMBA_LIBRE_ABIERTA` lo permiten: si no, `timba` es
 * siempre null y la ronda se crea como siempre.
 */
export function useTimbaDeLaRonda(permiso: boolean) {
  const puedeElegir = TIMBA_LIBRE_ABIERTA && permiso
  const [elegida, setTimba] = useState<TimbaDelFormulario | null>(null)
  return {
    puedeElegir,
    timba: puedeElegir ? elegida : null,
    setTimba,
    elegir: () => setTimba(t => t ?? timbaDePlantilla(PLANTILLA_INICIAL)),
    soltar: () => setTimba(null),
  }
}
