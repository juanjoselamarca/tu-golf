'use client'

import { useState } from 'react'
import { stripGenderMarker } from '@/golf/courses/course-name'
import type { FormularioDeRonda } from './useFormularioDeRonda'
import { useSetupDeCancha, type EstadoDeCancha } from './useSetupDeCancha'

/**
 * La ficha con que se juega la cancha elegida, y su setup. Es la elegida, salvo una carta de damas que solo publica el
 * Rojo con un varón en la ronda: ahí es la de varones (`laCartaDeVaronesSirve`), donde él tiene tee y la dama su mismo
 * Rojo. Se DERIVA de quiénes juegan: sirve igual si el varón se suma después, y si se va vuelve la carta elegida. Todo
 * lo que sigue lee el `form` que sale de acá: lo que se muestra es lo que se guarda.
 */
export function useCartaDeLaRonda(form: FormularioDeRonda, hayVaron: boolean): { form: FormularioDeRonda; setup: EstadoDeCancha } {
  const [hermana, setHermana] = useState<{ de: string; id: string } | null>(null)
  const deVarones = hayVaron && hermana?.de === form.courseId ? hermana.id : null
  const setup = useSetupDeCancha({ courseId: deVarones ?? form.courseId, nuevesRepetidos: form.nuevesRepetidos, hoyos: form.hoyosElegidos })
  // Durante el render y no en un efecto: ningún efecto alcanza a ver al varón con los tees de la carta de damas, que le
  // cambiarían el suyo (`useTeesCoherentes`).
  if (!deVarones && form.courseId && setup.cartaDeVarones && hermana?.de !== form.courseId) {
    setHermana({ de: form.courseId, id: setup.cartaDeVarones })
  }
  return { form: deVarones ? { ...form, courseId: deVarones, cancha: stripGenderMarker(form.cancha) } : form, setup }
}
