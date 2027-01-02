'use client'

import { useEffect, useRef, useState } from 'react'
import type { CourseData } from '@/golf/core/course-handicap'
import { hoyosDelHcpVisibleDelEquipo } from '@/golf/ronda-libre/hcp-del-equipo'
import { canchaDeLosEquipos } from '@/lib/data/ronda-libre-equipos'
import { captureError } from '@/lib/error-tracking'
import { createClient } from '@/lib/supabase'

/** La espera antes de cada reintento si la lectura falla (la señal en el club va y viene). Después se intenta al volver la señal. */
const ESPERAS_MS: readonly number[] = [2000, 5000, 10000]

interface Args {
  /** El formato tiene HCP de equipo y se juega neto: si no, no se lee nada. */
  activo: boolean
  courseId: string | null
  holes: number
  hoyoInicio: number | null
  recorridos: readonly string[]
  tees: readonly (string | null)[]
}

export interface CanchaDeLosEquipos {
  /** `undefined` = todavía no llegan; `null` = ese tee no tiene datos. */
  datosDe: (tee: string | null) => CourseData | null | undefined
  /** Se acabaron los reintentos: la lectura espera la señal o `reintentar`. */
  fallo: boolean
  reintentar: () => void
}

/**
 * Los datos de cancha de cada tee para el HCP de un equipo, leídos con la misma función que los usa al crear
 * (`canchaDeLosEquipos`): el número que se muestra es el que queda guardado.
 */
export function useCanchaDeLosEquipos({ activo, courseId, holes, hoyoInicio, recorridos, tees }: Args): CanchaDeLosEquipos {
  const distintos = [...new Set(tees.flatMap(t => (t ? [t] : [])))].sort()
  const ronda = { courseId, holes, hoyoInicio, recorridos: [...recorridos] }
  const claveDeCancha = JSON.stringify(ronda)
  const clave = activo && courseId && distintos.length > 0 ? JSON.stringify([ronda, distintos]) : null
  const [leidos, setLeidos] = useState<{ cancha: string; porTee: ReadonlyMap<string, CourseData | null> }>({ cancha: '', porTee: new Map() })
  const [claveCaida, setClaveCaida] = useState<string | null>(null)
  const reanudar = useRef<() => void>(() => {})

  useEffect(() => {
    if (!clave) return
    const [cancha, pedidos] = JSON.parse(clave) as [typeof ronda, string[]]
    const deLaCancha = JSON.stringify(cancha)
    let vigente = true
    let reloj: ReturnType<typeof setTimeout> | undefined
    /** Se acabaron los reintentos: lo que sigue lo parte la señal o volver a la app. */
    let detenido = false
    const leer = async (intento: number) => {
      try {
        const datosDe = canchaDeLosEquipos(createClient(), cancha, { lanzarSiFalla: true })
        const hoyos = hoyosDelHcpVisibleDelEquipo(cancha.holes)
        const filas = await Promise.all(pedidos.map(async tee => [tee, await datosDe(tee, hoyos)] as const))
        if (vigente) setLeidos(prev => ({ cancha: deLaCancha, porTee: new Map([...(prev.cancha === deLaCancha ? prev.porTee : []), ...filas]) }))
      } catch (err) {
        if (!vigente) return
        if (intento < ESPERAS_MS.length) reloj = setTimeout(() => void leer(intento + 1), ESPERAS_MS[intento])
        else {
          detenido = true
          setClaveCaida(clave)
          void captureError(err, { context: 'ronda-libre.nueva.cancha-de-los-equipos', level: 'warning', meta: { courseId: cancha.courseId, tees: pedidos } })
        }
      }
    }
    const otraVez = () => {
      if (!detenido) return
      detenido = false
      setClaveCaida(null)
      void leer(0)
    }
    reanudar.current = otraVez
    const alVolver = () => { if (document.visibilityState === 'visible') otraVez() }
    window.addEventListener('online', alVolver)
    document.addEventListener('visibilitychange', alVolver)
    void leer(0)
    return () => {
      vigente = false
      clearTimeout(reloj)
      window.removeEventListener('online', alVolver)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [clave])

  return {
    datosDe: tee => (tee && leidos.cancha === claveDeCancha ? leidos.porTee.get(tee) : undefined),
    fallo: clave != null && claveCaida === clave,
    reintentar: () => reanudar.current(),
  }
}
