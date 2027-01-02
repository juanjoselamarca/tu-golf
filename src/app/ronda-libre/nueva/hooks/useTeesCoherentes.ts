'use client'

import { useEffect } from 'react'
import { esTeeRojo, sinTeesParaElGenero, teeHeredadoPara } from '@/golf/courses/tee-solo-damas'
import { TEE_SUGERIDO_POR_DEFECTO, teeSugerido, teesDeLosRecorridos } from '@/golf/courses/tees-de-recorridos'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'
import type { RivalDelCreador } from './useFormularioDeRonda'

interface Args {
  /** Tees que publica la cancha elegida (vacío mientras carga o si no publica). */
  tees: CourseTee[]
  /** Recorridos elegidos en canchas de 27/36 hoyos. */
  recorridos: string[]
  /** El rojo de damas no se pudo leer (`SetupDeCancha.rojoSinLeer`): que no esté en `tees` no dice que no exista. */
  rojoSinLeer?: boolean
  teeGlobal: string
  /** Género del creador (el tee de la ronda es el suyo): a un varón no se le sugiere el rojo. */
  generoDelCreador: string | null
  onTeeGlobal: (tee: string) => void
  rivales: RivalDelCreador[]
  /** null = el rival pasa a heredar el tee de la ronda. */
  onTeeDeRival: (idx: number, tee: string | null) => void
}

/**
 * Mantiene cada tee elegido dentro de los que la cancha y la combinación de
 * recorridos ofrecen, SIN pisar una elección que sigue siendo válida.
 *
 * Antes la cancha imponía "blanco" cada vez que cargaba: repetir una ronda
 * desde azules la dejaba en blancos, y el creador sólo lo notaba en el
 * resumen (o no lo notaba, y jugaba con el slope equivocado). En canchas de 27
 * hoyos, cambiar de combinación dejaba un tee de OTRA combinación elegido.
 * Ahora sólo se corrige un tee que ya no existe, y se prefiere el mismo color.
 */
export function useTeesCoherentes({ tees, recorridos, rojoSinLeer = false, teeGlobal, generoDelCreador, onTeeGlobal, rivales, onTeeDeRival }: Args) {
  useEffect(() => {
    // Sin tees cargados (o una ficha sin tees publicados) no hay nada que corregir.
    const disponibles = teesDeLosRecorridos(tees, recorridos)
    const hayTees = disponibles.length > 0
    const sePuedeCorregir = (tee: string) => !(rojoSinLeer && esTeeRojo(tee))
    const global = teeSugerido(tees, recorridos, teeGlobal, generoDelCreador)
    if (!sePuedeCorregir(teeGlobal)) {
      // Queda como está: la ronda espera a que se lea el rojo.
    } else if (global) {
      if (global !== teeGlobal) onTeeGlobal(global)
    } else if (hayTees && teeGlobal !== TEE_SUGERIDO_POR_DEFECTO) {
      // Un varón en una ficha que solo publica el rojo de damas: no hay cuál elegir, así que juega como en una cancha sin
      // tees. Pedirle uno lo dejaba sin salida: la lista para elegirlo venía vacía.
      onTeeGlobal(TEE_SUGERIDO_POR_DEFECTO)
    }
    const elDeLaRondaNoSePublica = hayTees && !global && sePuedeCorregir(teeGlobal)
    const teeDeLaRonda = global ?? (elDeLaRondaNoSePublica ? TEE_SUGERIDO_POR_DEFECTO : teeGlobal)

    rivales.forEach((rival, idx) => {
      const sinTees = sinTeesParaElGenero(disponibles, rival.genero)
      if (!rival.tees) {
        // `null` = hereda el tee de la ronda: no hay nada que corregir, salvo que no lo pueda heredar y tampoco haya otro
        // para él, o que herede el de un creador sin tees y para este jugador sí haya uno.
        if (sinTees && teeHeredadoPara(teeDeLaRonda, rival.genero) == null) onTeeDeRival(idx, TEE_SUGERIDO_POR_DEFECTO)
        else if (!sinTees && elDeLaRondaNoSePublica) onTeeDeRival(idx, teeSugerido(tees, recorridos, null, rival.genero))
        return
      }
      if (!sePuedeCorregir(rival.tees)) return
      const propio = teeSugerido(tees, recorridos, rival.tees, rival.genero)
      if (propio) {
        if (propio !== rival.tees) onTeeDeRival(idx, propio)
      } else if (sinTees) {
        if (rival.tees !== TEE_SUGERIDO_POR_DEFECTO) onTeeDeRival(idx, TEE_SUGERIDO_POR_DEFECTO)
      } else if (hayTees) {
        // Su tee no está en la cancha y no hay otro que sugerirle: vuelve a heredar el de la ronda (`teeDelRival`
        // decide si puede o si su tarjeta pide «Elige tee»).
        onTeeDeRival(idx, null)
      }
    })
    // Los callbacks son setters del formulario; incluirlos obligaría a
    // memoizarlos sin cambiar nada de lo que este efecto decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tees, recorridos, rojoSinLeer, teeGlobal, generoDelCreador, rivales])
}
