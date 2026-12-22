// src/hooks/en-vivo/useLlaveDeMatchPlay.ts
//
// Estado de la vista de la llave del en vivo (`LlaveDeMatchPlay`, PR 5b): qué ronda se mira y qué cruce está abierto.
// Mientras quien mira no toca nada, la vista sigue a la ronda en juego (`rondaInicial`): si la llave avanza con el
// polling, avanza con ella. Al elegir una pestaña o abrir un cruce, se queda en esa ronda (una tira abierta no salta
// de ronda sola). Lo que muestra cada fila sale de `llave-texto.ts`.
//
// `matchInicial` (`?match=<grupo>`, como en la copa, LB-I): quien acaba de finalizar la tarjeta de su cruce llega a esa
// ronda con el cruce abierto. Una sola vez, y también si el cruce aparece recién con una respuesta del polling; un
// grupo que no está en la llave se ignora.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import {
  byesDeLaRonda, campeonDeLaLlaveEnVivo, filasDeLaRonda, resumenDeLaRonda, rondaEnJuego, rondaInicial,
} from '@/app/torneo/[slug]/en-vivo/formats/llave/llave-texto'

/** El cruce que juega el grupo pedido, con su ronda y la clave de su fila; null si no está. */
export function crucePedidoEnLaLlave(llave: LlaveEnVivo, grupo: string | null | undefined): { ronda: number; clave: string } | null {
  if (typeof grupo !== 'string' || grupo === '') return null
  for (const r of llave.rondas) {
    const c = r.cruces.find((x) => x.groupId === grupo)
    if (c) return { ronda: c.ronda, clave: `${c.ronda}-${c.posicion}` }
  }
  return null
}

export function useLlaveDeMatchPlay(llave: LlaveEnVivo, matchInicial?: string | null) {
  const pedido = crucePedidoEnLaLlave(llave, matchInicial)
  const [elegida, setElegida] = useState<number | null>(pedido?.ronda ?? null)
  const [abierto, setAbierto] = useState<string | null>(pedido?.clave ?? null)
  const llevado = useRef(pedido != null)
  // El pedido se aplicó (abrió su ronda y su cruce): solo entonces la vista lo lleva a la pantalla.
  const [aplicado, setAplicado] = useState(pedido != null)
  useEffect(() => {
    if (!pedido || llevado.current) return
    llevado.current = true
    // Llega tarde (con el polling): solo si quien mira todavía no tocó nada; si ya eligió, manda lo suyo.
    if (elegida != null || abierto != null) return
    setElegida(pedido.ronda)
    setAbierto(pedido.clave)
    setAplicado(true)
  }, [pedido, elegida, abierto])
  const [byesAbiertos, setByesAbiertos] = useState(false)

  const numero = elegida ?? rondaInicial(llave)
  const ronda = llave.rondas.find((r) => r.ronda === numero) ?? llave.rondas[0]
  const todas = useMemo(() => (ronda ? filasDeLaRonda(llave, ronda) : []), [llave, ronda])
  const { filas, byes } = useMemo(() => byesDeLaRonda(todas), [todas])
  const pestanas = useMemo(
    () => llave.rondas.map((r) => ({ ronda: r.ronda, nombre: r.nombre, enJuego: rondaEnJuego(r) })),
    [llave],
  )

  const irARonda = useCallback((r: number) => {
    setElegida(r)
    setAbierto(null)
    setByesAbiertos(false)
  }, [])
  const alternar = useCallback((clave: string) => {
    setElegida(numero)
    setAbierto((a) => (a === clave ? null : clave))
  }, [numero])

  return {
    ronda: ronda?.ronda ?? 1,
    pestanas,
    filas,
    /** Los bye colapsados en una fila (null = van en `filas`); `byesAbiertos` = desplegados. */
    byes,
    byesAbiertos,
    alternarByes: () => setByesAbiertos((v) => !v),
    resumen: ronda ? resumenDeLaRonda(ronda) : null,
    campeon: campeonDeLaLlaveEnVivo(llave),
    abierto,
    /**
     * Clave de la fila del cruce pedido por `?match=` (para llevarla a la vista y darle el foco); null sin pedido o si
     * llegó tarde y quien mira ya había elegido otra cosa (no se lo mueve).
     */
    pedido: aplicado ? (pedido?.clave ?? null) : null,
    /** Clave del cruce pedido por `?match=` aunque haya llegado tarde: su tira muestra «Ver la tarjeta». */
    crucePedido: pedido?.clave ?? null,
    irARonda,
    alternar,
  }
}
