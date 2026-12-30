'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import {
  fetchSetupDeCancha,
  SETUP_DE_CANCHA_VACIO,
  type SetupDeCancha,
} from '@/lib/data/ronda-libre-nueva'

/** Los nueves de una ronda repetida o precargada, para la cancha en que se jugó. */
export interface NuevesRepetidos {
  courseId: string
  recorridos: string[]
}

interface Args {
  courseId: string | null
  /** Si son de esta cancha, se eligen al llegar en vez de los dos primeros del catálogo. */
  nuevesRepetidos?: NuevesRepetidos | null
}

export interface EstadoDeCancha extends SetupDeCancha {
  /** Recorridos elegidos por el usuario (canchas 27/36h). */
  recorridosElegidos: string[]
  setRecorridosElegidos: (recorridos: string[]) => void
  cargando: boolean
  /** La lectura de la cancha falló: la pantalla muestra el error con «Reintentar», nunca los tees genéricos. */
  error: boolean
  reintentar: () => void
}

/** Lo cargado, amarrado a la cancha para la que se pidió. */
interface Cargado {
  courseId: string
  setup: SetupDeCancha
  error: boolean
}

/**
 * Trae detalles, tees y recorridos de la cancha elegida, y mantiene la selección
 * de recorridos coherente con ella.
 *
 * Lo cargado queda amarrado a su `courseId` y sólo se entrega si coincide con
 * la cancha elegida AHORA. Así, desde el mismo render en que cambia la cancha,
 * nadie ve los tees ni los recorridos de la anterior: ni el submit (que los
 * mandaría como `recorridos` de una cancha que no los tiene) ni la corrección
 * de tees, que validaría el tee de la ronda nueva contra la cancha vieja y lo
 * pisaría antes de que llegue la buena. Limpiar en el efecto no alcanza: los
 * demás efectos de ese mismo render ya leyeron el valor viejo.
 */
export function useSetupDeCancha({ courseId, nuevesRepetidos = null }: Args): EstadoDeCancha {
  const [cargado, setCargado] = useState<Cargado | null>(null)
  // Leído al llegar la cancha, no como dependencia: cambiarlo no vuelve a pedir la cancha.
  const repetidos = useRef(nuevesRepetidos)
  repetidos.current = nuevesRepetidos
  const [recorridosElegidos, setRecorridosElegidos] = useState<string[]>([])
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    if (!courseId) return

    let cancelado = false
    fetchSetupDeCancha(courseId)
      .then(nuevo => {
        if (cancelado) return
        setCargado({ courseId, setup: nuevo, error: false })
        setRecorridosElegidos(nuevesAlLlegar(nuevo.loops.map(l => l.recorrido), courseId, repetidos.current))
      })
      .catch(err => {
        if (cancelado) return
        captureError(err, { context: 'ronda-libre.nueva.setup-cancha', meta: { courseId } })
        setCargado({ courseId, setup: SETUP_DE_CANCHA_VACIO, error: true })
        setRecorridosElegidos([])
      })

    return () => { cancelado = true }
  }, [courseId, intento])

  const reintentar = useCallback(() => {
    setCargado(null)
    setIntento(n => n + 1)
  }, [])

  const vigente = courseId !== null && cargado?.courseId === courseId
  return {
    ...(vigente ? cargado.setup : SETUP_DE_CANCHA_VACIO),
    recorridosElegidos: vigente ? recorridosElegidos : [],
    setRecorridosElegidos,
    cargando: courseId !== null && !vigente,
    error: vigente && cargado.error,
    reintentar,
  }
}

/**
 * Los nueves que quedan elegidos al llegar una cancha. Si es la de una ronda repetida, los de esa ronda (los que la
 * cancha todavía tiene, en su orden; sin repetir). Si no, o si ya no queda ninguno, los dos primeros del catálogo: son
 * los 18 hoyos más comunes y dejan una ronda válida sin elegir. Con menos de dos recorridos no hay nada que elegir.
 */
export function nuevesAlLlegar(catalogo: string[], courseId: string, repetidos: NuevesRepetidos | null): string[] {
  if (catalogo.length < 2) return []
  const deLaRonda = repetidos?.courseId === courseId
    ? repetidos.recorridos.filter((r, i, todos) => catalogo.includes(r) && todos.indexOf(r) === i).slice(0, 2)
    : []
  return deLaRonda.length > 0 ? deLaRonda : catalogo.slice(0, 2)
}
