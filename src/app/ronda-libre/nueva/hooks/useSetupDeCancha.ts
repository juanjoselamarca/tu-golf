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
  /**
   * Si son de esta cancha, se eligen al llegar en vez de los dos primeros del catálogo; si la cancha ya estaba
   * cargada, al repetir (cada repetir trae un objeto nuevo). Tiene que ser estable entre renders (estado del
   * formulario, `useFormularioDeRonda`): un objeto nuevo en cada render sería un «repetir» en cada render.
   */
  nuevesRepetidos?: NuevesRepetidos | null
  /** Hoyos elegidos: con 18 y un solo nueve repetido, se completa con el siguiente. */
  hoyos?: 9 | 18
}

export interface EstadoDeCancha extends SetupDeCancha {
  /** Recorridos elegidos por el usuario (canchas 27/36h). */
  recorridosElegidos: string[]
  setRecorridosElegidos: (recorridos: string[]) => void
  cargando: boolean
  /** La lectura de la cancha falló: la pantalla muestra el error con «Reintentar», nunca los tees genéricos. */
  error: boolean
  reintentar: () => void
  /** Cargando por un «Reintentar»: su aviso conserva el lugar, para que nada suba bajo el dedo. */
  reintentando: boolean
  /** Se está volviendo a leer el rojo de damas que no llegó (`rojoSinLeer`): lo demás sigue vigente y a la vista. */
  releyendo: boolean
}

/** Con mala señal una lectura puede no contestar nunca: pasado este plazo se ofrece «Reintentar». */
export const PLAZO_DE_LA_CANCHA_MS = 12_000

/** Lo cargado, amarrado a la cancha para la que se pidió. */
interface Cargado {
  courseId: string
  setup: SetupDeCancha
  error: boolean
  releyendo?: boolean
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
export function useSetupDeCancha({ courseId, nuevesRepetidos = null, hoyos = 18 }: Args): EstadoDeCancha {
  const [cargado, setCargado] = useState<Cargado | null>(null)
  // Leídos al llegar la cancha (en el `.then`, siempre después de este efecto), no como dependencia: cambiarlos no
  // vuelve a pedir la cancha.
  const repetidos = useRef(nuevesRepetidos)
  const hoyosRef = useRef(hoyos)
  useEffect(() => {
    repetidos.current = nuevesRepetidos
    hoyosRef.current = hoyos
  }, [nuevesRepetidos, hoyos])
  const [recorridosElegidos, setRecorridosElegidos] = useState<string[]>([])
  const [intento, setIntento] = useState(0)
  const [reintentada, setReintentada] = useState(false)
  // Otra cancha empieza de cero: al volver a la que se había reintentado, su carga es una normal.
  const [canchaVista, setCanchaVista] = useState(courseId)
  if (courseId !== canchaVista) {
    setCanchaVista(courseId)
    // También lo cargado: al volver a una cancha se lee de nuevo, y lo de antes no puede pasar por listo mientras tanto.
    setCargado(null)
    setReintentada(false)
  }
  /**
   * La cancha que se está leyendo, entre todos sus intentos: el primero que llega completo la deja `listo` y los demás sobran.
   * `parcial`: llegó todo menos el rojo de damas; lo que siga no puede tapar lo que ya está.
   */
  const lectura = useRef<{ courseId: string; listo: boolean; parcial: boolean } | null>(null)

  useEffect(() => {
    if (lectura.current?.courseId !== courseId) lectura.current = courseId ? { courseId, listo: false, parcial: false } : null
    if (!courseId) return

    // «Reintentar» reemplaza el plazo y el fallo de este intento, pero no su respuesta: con señal lenta, descartarla en cada
    // toque sería no cargar nunca. Solo otra cancha la descarta.
    let cancelado = false
    const falta = () => lectura.current?.courseId === courseId && !lectura.current.listo
    const sinCargar = (err: unknown, level: 'error' | 'warning') => {
      captureError(err, { context: 'ronda-libre.nueva.setup-cancha', level, meta: { courseId } })
      if (lectura.current?.parcial) {
        setCargado(c => (c ? { ...c, releyendo: false } : c))
        return
      }
      setCargado({ courseId, setup: SETUP_DE_CANCHA_VACIO, error: true })
      setRecorridosElegidos([])
    }
    // No corta la lectura: si llega tarde, sirve igual.
    const plazo = setTimeout(() => {
      if (cancelado || !falta()) return
      sinCargar(new Error('La cancha no contestó a tiempo'), 'warning')
    }, PLAZO_DE_LA_CANCHA_MS)
    fetchSetupDeCancha(courseId)
      .then(nuevo => {
        if (!falta() || !lectura.current) return
        const yaEstaba = lectura.current.parcial
        lectura.current.listo = !nuevo.rojoSinLeer
        lectura.current.parcial = !lectura.current.listo
        clearTimeout(plazo)
        setCargado({ courseId, setup: nuevo, error: false })
        // Releer el rojo no toca los nueves que ya se eligieron.
        if (!yaEstaba) setRecorridosElegidos(nuevesAlLlegar(nuevo.loops.map(l => l.recorrido), courseId, repetidos.current, hoyosRef.current))
      })
      .catch(err => {
        if (cancelado || !falta()) return
        clearTimeout(plazo)
        sinCargar(err, 'error')
      })

    return () => {
      cancelado = true
      clearTimeout(plazo)
    }
  }, [courseId, intento])

  // Repetir una ronda de la cancha que ya está cargada no vuelve a pedirla: sus nueves se aplican acá, DURANTE el
  // render (ajustar estado cuando cambia una prop) y no en un efecto. React vuelve a renderizar antes de correr los
  // efectos, así que `useTeesCoherentes` nunca ve el tee de la ronda repetida junto a los nueves de antes: con un
  // efecto, ese commit intermedio corregía el tee a otro color (blanco) y la ronda repetida quedaba con otro tee.
  const [repetidosVistos, setRepetidosVistos] = useState(nuevesRepetidos)
  if (nuevesRepetidos !== repetidosVistos) {
    setRepetidosVistos(nuevesRepetidos)
    const deEstaCancha = !!nuevesRepetidos && !!courseId && nuevesRepetidos.courseId === courseId
    // Si la cancha todavía no llega, no se hace nada: el fetch los lee al llegar (`repetidos.current`).
    if (deEstaCancha && cargado?.courseId === courseId && !cargado.error) {
      setRecorridosElegidos(nuevesAlLlegar(cargado.setup.loops.map(l => l.recorrido), courseId, nuevesRepetidos, hoyos))
    }
  }

  const reintentar = useCallback(() => {
    // Llegó justo antes del toque: ya no hay nada que reintentar.
    if (lectura.current?.listo) return
    if (lectura.current?.parcial) {
      setCargado(c => (c ? { ...c, releyendo: true } : c))
    } else {
      setCargado(null)
      setReintentada(true)
    }
    setIntento(n => n + 1)
  }, [])

  const vigente = courseId !== null && cargado?.courseId === courseId
  const cargando = courseId !== null && !vigente
  return {
    ...(vigente ? cargado.setup : SETUP_DE_CANCHA_VACIO),
    recorridosElegidos: vigente ? recorridosElegidos : [],
    setRecorridosElegidos,
    cargando,
    error: vigente && cargado.error,
    reintentar,
    reintentando: cargando && reintentada,
    releyendo: vigente && !!cargado.releyendo,
  }
}

/**
 * Los nueves que quedan elegidos al llegar una cancha. Si es la de una ronda repetida, los de esa ronda (los que la
 * cancha todavía tiene, en su orden; sin repetir). Si no, o si ya no queda ninguno, los dos primeros del catálogo: son
 * los 18 hoyos más comunes y dejan una ronda válida sin elegir. Con menos de dos recorridos no hay nada que elegir.
 */
export function nuevesAlLlegar(
  catalogo: string[],
  courseId: string,
  repetidos: NuevesRepetidos | null,
  hoyos: 9 | 18 = 18,
): string[] {
  if (catalogo.length < 2) return []
  const deLaRonda = repetidos?.courseId === courseId
    ? repetidos.recorridos.filter((r, i, todos) => catalogo.includes(r) && todos.indexOf(r) === i).slice(0, 2)
    : []
  if (deLaRonda.length === 0) return catalogo.slice(0, 2)
  // Con 18 hoyos un nueve solo no arma la ronda: se suma el siguiente, como al pasar de 9 a 18 (`completarNueves`).
  return hoyos === 18 ? [...deLaRonda, ...catalogo.filter(r => !deLaRonda.includes(r))].slice(0, 2) : deLaRonda
}
