'use client'

import { useEffect, useRef, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import {
  cargarCourseData,
  cargarCourseDataParaMostrar,
  resolverCourseHandicap,
  resolverCourseHandicapDisplay,
  type CourseData,
} from '@/golf/core/course-handicap'
import { indiceParaHcpVisible } from '@/golf/core/indice-desde-course-handicap'

interface Args {
  courseId: string | null
  /** Par publicado por la cancha. `null` si todavía no se cargó. */
  parTotal: number | null
  /** Hoyos que juega la ronda que se está creando. */
  holes: number
  /** Hoyo de salida: una ronda de 9 por el 10 reparte golpes con los ratings y el par de la vuelta. */
  hoyoInicio?: number | null
  /** Recorridos elegidos en canchas 27/36h. Vacío en cancha simple. */
  recorridos: string[]
  /** Tees que hay que poder cotizar: el global de la ronda y los de cada jugador. */
  teesEnJuego: string[]
}

/** Reintentos tras un dato de cancha que no llegó, y la espera entre uno y otro. */
const MAX_REINTENTOS = 2
const ESPERA_REINTENTO_MS = 3000

type PorIndiceYTee = (indice: number | null | undefined, tee: string | null | undefined) => number | null

export interface HandicapDeCancha {
  /**
   * Golpes que recibe un jugador de este índice desde este tee EN ESTA RONDA
   * (en 9 hoyos, los de 9), o `null` si todavía no se puede saber (sin índice,
   * sin cancha, o el dato aún cargando). Para CALCULAR (la ventaja del match),
   * nunca para el rótulo "HCP".
   */
  golpesDe: PorIndiceYTee
  /**
   * El handicap que se MUESTRA ("HCP 15"): siempre el de 18 hoyos, aunque la
   * ronda sea de 9 (regla de Juanjo, 12-nov-2026: un HCP partido en 2 pierde
   * significado). Mismo cálculo que la vista en vivo y el scorer
   * (`resolverCourseHandicapDisplay`), así el número no cambia al crear la ronda.
   */
  hcpVisibleDe: PorIndiceYTee
  /**
   * «HCP a mano»: el índice que, con este tee y en esta ronda, MUESTRA exactamente ese HCP (la inversa de
   * `hcpVisibleDe`, con los mismos datos). Tres estados que no son el mismo: el dato todavía no llega; no llegó
   * (corte de señal o cancha sin el dato, que no se distinguen: derivar ahí jugaría con otro número que el servidor);
   * o ningún índice del rango WHS da ese HCP con este tee.
   */
  indiceParaHcp: (hcp: number, tee: string | null | undefined) => IndiceParaHcp
  /** Los datos con que se calcula el HCP visible de este tee (para mostrar la fórmula); `null` si no hay. */
  datosParaMostrar: (tee: string | null | undefined) => CourseData | null
  /** Vuelve a pedir el dato de la cancha que no llegó (el «Reintentar» de un HCP a mano en `sin-dato`). */
  reintentarCarga: () => void
}

export type IndiceParaHcp =
  | { estado: 'listo'; indice: number }
  | { estado: 'cargando' }
  | { estado: 'sin-dato' }
  | { estado: 'fuera-de-rango' }

/** Lo que se carga por tee: el CourseData con que se puntúa y el de 18h para mostrar. */
interface DatosDelTee {
  deLaRonda: CourseData | null
  paraMostrar: CourseData | null
}

/**
 * Golpes que va a repartir la ronda que se está creando, calculados por el
 * MISMO motor que va a usar el marcador.
 *
 * Antes el asistente calculaba `round(índice × slope/113 + (CR − par))` inline,
 * tres veces, con el par de 18 hoyos de la cancha. Dos consecuencias:
 *
 *  - Una ronda de 9 hoyos mostraba el handicap de 18 — el doble de golpes que
 *    los que el marcador iba a repartir. El organizador armaba el match con un
 *    número y jugaba con otro.
 *  - Sin el guardarrail de `rating-coherente`, una cancha con el rating cargado
 *    en la escala equivocada (C.G. Río Blanco: par 35, rating 55) mostraba +26
 *    golpes en la pantalla de confirmación.
 *
 * Ahora la previsualización pasa por `cargarCourseData` + `resolverCourseHandicap`,
 * que son los que usa el scorer: los golpes que se anuncian son los que se juegan.
 *
 * Lo que se MUESTRA como "HCP" es otra cosa (12-nov-2026): siempre el de 18 hoyos,
 * igual que en la vista en vivo. El arreglo de arriba había dejado el rótulo con
 * los golpes de 9 (la mitad), y la misma persona veía "HCP 8" al crear la ronda
 * y "HCP 15" en el marcador (inbox 2afd0036). Por eso hay dos funciones:
 * `golpesDe` para calcular y `hcpVisibleDe` para el rótulo.
 */
export function useHandicapDeCancha({
  courseId,
  parTotal,
  holes,
  hoyoInicio = 1,
  recorridos,
  teesEnJuego,
}: Args): HandicapDeCancha {
  /**
   * Lo ya cargado, en un ref y no en estado.
   *
   * La clave lleva TODO lo que cambia el CourseData, no sólo el tee: al pasar
   * de 18 a 9 hoyos hay que volver a preguntar, o la vista sigue mostrando los
   * golpes de la ronda de 18 — el doble.
   *
   * El ref es lo que hace que esto funcione. Con la caché en estado, el efecto
   * que la limpiaba y el que la llenaba corrían en el mismo commit: el segundo
   * leía la caché VIEJA, concluía que no faltaba nada, y después el primero la
   * vaciaba. Nadie volvía a pedir el dato y el HCP no aparecía nunca.
   */
  const cache = useRef(new Map<string, DatosDelTee>())
  /** CourseData de 18h por cancha y tee: lo llena `cargarCourseDataParaMostrar`. */
  const cache18h = useRef(new Map<string, CourseData | null>())
  const [version, setVersion] = useState(0)
  // Claves a las que les faltó un dato (señal intermitente en el club) y los
  // reintentos que les quedan. Mientras tanto se muestra el camino seguro (nunca
  // la mitad); se reintenta pocas veces para terminar en los mismos números que
  // verá el marcador, que recarga el dato.
  const reintentar = useRef(new Map<string, number>())
  // Cuándo puede volver a intentarse cada clave: cambiar un tee re-ejecuta el
  // efecto y no debe gastar los reintentos de golpe en pleno corte de señal.
  const noAntesDe = useRef(new Map<string, number>())
  const [reintento, setReintento] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const claveDeCancha = `${courseId}|${holes}|${hoyoInicio ?? 1}|${parTotal ?? ''}|${[...recorridos].sort().join(',')}`

  // Nombres normalizados y sin repetir: varios jugadores comparten tee y no hay
  // que pedir el mismo dato una vez por jugador.
  const tees = Array.from(new Set(teesEnJuego.filter(Boolean).map(t => t.toLowerCase()))).sort()
  const listaDeTees = tees.join(',')

  useEffect(() => {
    if (!courseId || tees.length === 0) return

    const faltan = tees.filter(tee => {
      const clave = `${claveDeCancha}|${tee}`
      if (!cache.current.has(clave)) return true
      return (reintentar.current.get(clave) ?? 0) > 0 && performance.now() >= (noAntesDe.current.get(clave) ?? 0)
    })
    if (faltan.length === 0) return

    let cancelado = false
    const tieneRecorridos = recorridos.length > 0

    Promise.all(
      faltan.map(async tee => {
        const clave = `${claveDeCancha}|${tee}`
        // En un reintento, lo que ya llegó bien no se vuelve a pedir: un segundo
        // corte de señal no puede pisar un dato bueno con uno vacío.
        let deLaRonda: CourseData | null = cache.current.get(clave)?.deLaRonda ?? null
        if (!deLaRonda) {
          try {
            deLaRonda = await cargarCourseData(
              courseId,
              tee,
              holes,
              parTotal ?? undefined,
              tieneRecorridos ? recorridos : null,
              hoyoInicio,
            )
          } catch (err) {
            captureError(err, {
              context: 'ronda-libre.nueva.course-data',
              meta: { courseId, tee, holes },
            })
            // `null` = sin datos de cancha. `resolverCourseHandicap` cae al camino
            // seguro (el índice, la mitad en 9 hoyos) y muestra un número honesto.
            // Dejar la clave sin escribir escondería el HCP para siempre.
          }
        }
        let paraMostrar: CourseData | null = null
        try {
          paraMostrar = await cargarCourseDataParaMostrar(
            deLaRonda,
            { courseId, tee, finalParTotal: parTotal ?? undefined, tieneRecorridos },
            cache18h.current,
            cargarCourseData,
          )
        } catch (err) {
          captureError(err, {
            context: 'ronda-libre.nueva.course-data-18h',
            meta: { courseId, tee, holes },
          })
          // Sin el dato de 18h se muestra el índice entero: nunca la mitad.
        }
        return [tee, { deLaRonda, paraMostrar }] as const
      }),
    ).then(cargados => {
      if (cancelado) return
      let hayQueReintentar = false
      for (const [tee, datos] of cargados) {
        const clave = `${claveDeCancha}|${tee}`
        cache.current.set(clave, datos)
        const incompleto = estaIncompleto(datos, tieneRecorridos)
        const pendientes = reintentar.current.get(clave)
        // 1ª falla: quedan MAX_REINTENTOS. Completo o reintentos agotados: se borra.
        const quedan = incompleto ? (pendientes === undefined ? MAX_REINTENTOS : pendientes - 1) : 0
        if (quedan > 0) {
          reintentar.current.set(clave, quedan)
          // Margen: el timer no debe llegar antes que el permiso.
          noAntesDe.current.set(clave, performance.now() + ESPERA_REINTENTO_MS - 200)
          // El 18h vacío quedó guardado en su caché: hay que soltarlo para volver a
          // pedirlo. Uno bueno (cargado por otra clave de la misma cancha) se conserva.
          const clave18h = `${courseId}|${tee}|18`
          if (cache18h.current.get(clave18h) == null) cache18h.current.delete(clave18h)
          hayQueReintentar = true
        } else {
          reintentar.current.delete(clave)
          noAntesDe.current.delete(clave)
        }
      }
      setVersion(v => v + 1)
      if (hayQueReintentar) {
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => setReintento(r => r + 1), ESPERA_REINTENTO_MS)
      }
    })

    return () => { cancelado = true }
    // `tees` se compara por su versión serializada: el array se reconstruye en
    // cada render y como dependencia dispararía el efecto sin parar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, claveDeCancha, listaDeTees, reintento])

  const datosDe = (indice: number | null | undefined, tee: string | null | undefined): DatosDelTee | null => {
    if (indice == null || !courseId) return null
    return cache.current.get(`${claveDeCancha}|${(tee || '').toLowerCase()}`) ?? null
  }

  const golpesDe: PorIndiceYTee = (indice, tee) => {
    const datos = datosDe(indice, tee)
    return datos && indice != null ? resolverCourseHandicap(indice, datos.deLaRonda, holes) : null
  }

  const hcpVisibleDe: PorIndiceYTee = (indice, tee) => {
    const datos = datosDe(indice, tee)
    return datos && indice != null ? resolverCourseHandicapDisplay(indice, datos.deLaRonda, datos.paraMostrar) : null
  }

  // `version` sólo existe para que el render siguiente lea la caché ya llena.
  void version

  const indiceParaHcp = (hcp: number, tee: string | null | undefined): IndiceParaHcp => {
    // Sin cancha elegida no hay nada que cargar: lo visible es el índice, y la vuelta también.
    if (!courseId) {
      const indice = indiceParaHcpVisible(hcp, null, null)
      return indice == null ? { estado: 'fuera-de-rango' } : { estado: 'listo', indice }
    }
    const clave = `${claveDeCancha}|${(tee || '').toLowerCase()}`
    const datos = cache.current.get(clave)
    if (!datos || (reintentar.current.get(clave) ?? 0) > 0) return { estado: 'cargando' }
    // Incompleto (sin la vuelta, o una vuelta de 9 sin su 18): el HCP de acá y el del marcador podrían no coincidir.
    if (estaIncompleto(datos, recorridos.length > 0)) return { estado: 'sin-dato' }
    const indice = indiceParaHcpVisible(hcp, datos.deLaRonda, datos.paraMostrar)
    return indice == null ? { estado: 'fuera-de-rango' } : { estado: 'listo', indice }
  }

  const datosParaMostrar = (tee: string | null | undefined): CourseData | null => {
    if (!courseId) return null
    const datos = cache.current.get(`${claveDeCancha}|${(tee || '').toLowerCase()}`)
    if (!datos?.deLaRonda) return null
    return datos.deLaRonda.is9Hole ? datos.paraMostrar : datos.deLaRonda
  }

  const reintentarCarga = () => {
    for (const [clave, datos] of cache.current) {
      if (clave.startsWith(`${claveDeCancha}|`) && estaIncompleto(datos, recorridos.length > 0)) {
        cache.current.delete(clave)
        reintentar.current.delete(clave)
        noAntesDe.current.delete(clave)
        if (courseId) {
          const clave18h = `${courseId}|${clave.slice(claveDeCancha.length + 1)}|18`
          if (cache18h.current.get(clave18h) == null) cache18h.current.delete(clave18h)
        }
      }
    }
    setReintento(r => r + 1)
  }

  return { golpesDe, hcpVisibleDe, indiceParaHcp, datosParaMostrar, reintentarCarga }
}

/**
 * Un corte de señal no lanza: Supabase devuelve `null`. Por eso "faltó el dato" es un vacío donde debería haber uno:
 * sin datos de la vuelta, o una vuelta de 9 de un solo recorrido sin su tee de 18.
 */
function estaIncompleto(datos: DatosDelTee, tieneRecorridos: boolean): boolean {
  return datos.deLaRonda === null || (datos.deLaRonda.is9Hole === true && !tieneRecorridos && datos.paraMostrar === null)
}
