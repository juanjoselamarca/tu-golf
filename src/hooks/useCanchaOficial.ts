'use client'

import { useEffect, useState } from 'react'
import { fetchCanchaOficial } from '@/lib/data/catalogo-de-canchas'
import { canchaOficial } from '@/golf/courses/club-oficial'

/**
 * La cancha de una ronda con el nombre oficial del club, para lo que sale de la app. `course_name` puede traer solo el
 * recorrido («Azul - Roja») o el género («… (VARONES)»): manda la ficha enlazada; mientras llega, o si no se pudo leer,
 * el nombre de la ronda sin el género.
 */
export function useCanchaOficial(courseId: string | null | undefined, courseName: string | null | undefined): string {
  const [ficha, setFicha] = useState<{ id: string; nombre: string } | null>(null)
  useEffect(() => {
    if (!courseId) return
    let vigente = true
    void fetchCanchaOficial(courseId).then(nombre => { if (vigente && nombre) setFicha({ id: courseId, nombre }) })
    return () => { vigente = false }
  }, [courseId])
  return ficha && ficha.id === courseId ? ficha.nombre : canchaOficial(courseName)
}
