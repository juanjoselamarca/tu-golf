'use client'

import { useEffect, useRef, useState } from 'react'
import { entradaConLaPrecarga, queSePrecarga, type Entrada } from './precarga-de-la-ronda'
import type { CreadorDeRonda } from './useCreadorDeRonda'
import type { FormularioDeRonda } from './useFormularioDeRonda'

/**
 * La pantalla abre con la última ronda (cancha, tee, hoyos, juego, hándicap), o al menos con la última cancha
 * (`queSePrecarga`). Se decide una sola vez, cuando ya llegó todo lo del creador (la cancha recordada llega antes que
 * las rondas), y solo si el usuario no eligió nada. Devuelve con qué paso abre la pantalla de dos pasos; la clásica no lo usa.
 */
export function usePrecargaDeLaRonda({ creador, form, marcarCanchaPrecargada }: {
  creador: Pick<CreadorDeRonda, 'cargado' | 'rondasRecientes' | 'ultimaCancha'>
  form: Pick<FormularioDeRonda, 'courseId' | 'cancha' | 'precargarUltimaRonda' | 'elegirCancha'>
  marcarCanchaPrecargada: () => void
}): Entrada {
  const precargada = useRef(false)
  const [entrada, setEntrada] = useState<Entrada>('paso1')
  useEffect(() => {
    if (!creador.cargado || precargada.current) return
    precargada.current = true
    // Una cancha escrita a mano no tiene id: basta el nombre para saber que ya eligió.
    if (form.courseId || form.cancha) return
    const precarga = queSePrecarga(creador.rondasRecientes[0] ?? null, creador.ultimaCancha)
    // Una ronda vieja puede venir sin nombre de cancha: ahí no queda cancha puesta, y la que elija después es suya.
    const nombrePrecargado = !precarga ? '' : 'ronda' in precarga ? precarga.ronda.course_name : precarga.cancha.nombre
    if (nombrePrecargado) marcarCanchaPrecargada()
    if (precarga && 'ronda' in precarga) form.precargarUltimaRonda(precarga.ronda)
    else if (precarga) form.elegirCancha(precarga.cancha)
    setEntrada(entradaConLaPrecarga(precarga))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creador.cargado])
  return entrada
}
