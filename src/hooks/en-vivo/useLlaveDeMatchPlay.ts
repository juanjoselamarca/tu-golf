// src/hooks/en-vivo/useLlaveDeMatchPlay.ts
//
// Estado de la vista de la llave del en vivo (`LlaveDeMatchPlay`, PR 5b): qué ronda se mira y qué cruce está abierto.
// Mientras quien mira no elige una pestaña, la vista sigue a la ronda en juego (`rondaInicial`): si la llave avanza
// con el polling, avanza con ella. Al elegir una, se queda ahí. Lo que muestra cada fila sale de `llave-texto.ts`.

import { useCallback, useMemo, useState } from 'react'
import type { LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import {
  campeonDeLaLlaveEnVivo, filasDeLaRonda, resumenDeLaRonda, rondaEnJuego, rondaInicial,
} from '@/app/torneo/[slug]/en-vivo/formats/llave/llave-texto'

export function useLlaveDeMatchPlay(llave: LlaveEnVivo) {
  const [elegida, setElegida] = useState<number | null>(null)
  const [abierto, setAbierto] = useState<string | null>(null)

  const numero = elegida ?? rondaInicial(llave)
  const ronda = llave.rondas.find((r) => r.ronda === numero) ?? llave.rondas[0]
  const filas = useMemo(() => (ronda ? filasDeLaRonda(llave, ronda) : []), [llave, ronda])
  const pestanas = useMemo(
    () => llave.rondas.map((r) => ({ ronda: r.ronda, nombre: r.nombre, enJuego: rondaEnJuego(r) })),
    [llave],
  )

  const irARonda = useCallback((r: number) => {
    setElegida(r)
    setAbierto(null)
  }, [])
  const alternar = useCallback((clave: string) => setAbierto((a) => (a === clave ? null : clave)), [])

  return {
    ronda: ronda?.ronda ?? 1,
    pestanas,
    filas,
    resumen: ronda ? resumenDeLaRonda(ronda) : null,
    campeon: campeonDeLaLlaveEnVivo(llave),
    abierto,
    irARonda,
    alternar,
  }
}
