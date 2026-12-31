'use client'

import { useEffect, useState } from 'react'
import { fetchFichaDeLaCancha } from '@/lib/data/catalogo-de-canchas'
import { nombreDeLaCanchaDeLaRonda, type FichaDeLaRonda } from '@/golf/courses/club-oficial'

/**
 * La cancha de una ronda con el nombre oficial del club, para lo que sale de la app. `course_name` puede traer solo el
 * recorrido («Azul - Roja») o el género («… (VARONES)»): decide `canchaDeLaRonda` con la ficha enlazada. Mientras la
 * ficha llega, o si no se pudo leer (se relee al volver la señal), el nombre de la ronda sin el género.
 */
export function useCanchaOficial(courseId: string | null | undefined, courseName: string | null | undefined): string {
  const [leida, setLeida] = useState<{ id: string; ficha: FichaDeLaRonda } | null>(null)
  useEffect(() => {
    if (!courseId) return
    let vigente = true
    // Una lectura sin respuesta no borra la que ya llegó.
    const leer = () => void fetchFichaDeLaCancha(courseId).then(ficha => { if (vigente && ficha) setLeida({ id: courseId, ficha }) })
    leer()
    window.addEventListener('online', leer)
    return () => { vigente = false; window.removeEventListener('online', leer) }
  }, [courseId])
  return nombreDeLaCanchaDeLaRonda(courseName, leida && leida.id === courseId ? leida.ficha : null)
}
