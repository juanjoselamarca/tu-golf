'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { stripGenderMarker } from '@/golf/courses/course-name'
import { sinTeesParaElGenero } from '@/golf/courses/tee-solo-damas'
import { fetchCartaDeVarones } from '@/lib/data/ronda-libre-nueva'
import { captureError } from '@/lib/error-tracking'
import type { FormularioDeRonda } from './useFormularioDeRonda'
import { PLAZO_DE_LA_CANCHA_MS, useSetupDeCancha, type EstadoDeCancha } from './useSetupDeCancha'

/** La búsqueda de la ficha de varones de la carta `de`. */
interface Busqueda {
  de: string
  /** Único entre todas las búsquedas: cada intento tiene su plazo, y uno soltado no contesta por otro. */
  intento: number
  estado: 'buscando' | 'no-hay' | 'fallo' | 'hallada'
  id: string | null
  /** Pasó el plazo sin la ficha completa: se juega con la elegida. Si llega tarde, sirve igual. */
  vencida: boolean
}

export interface CartaDeLaRonda {
  form: FormularioDeRonda
  setup: EstadoDeCancha
  /**
   * La ficha de varones no se pudo leer (falló o no llegó a tiempo): `setup` es el de la carta de damas, que no dice nada de los tees
   * de un varón. No es lo mismo que una cancha sin esa ficha, y por eso nadie cambia de tee con esto. `setup.reintentar` la vuelve a leer.
   */
  varonesSinLeer: boolean
}

/**
 * La ficha con que se juega la cancha elegida, y su setup. Es la elegida, salvo una carta de damas que solo publica el
 * Rojo con un varón en la ronda: ahí es la de varones (`laCartaDeVaronesSirve`), donde él tiene tee y la dama su mismo
 * Rojo. Se DERIVA de quiénes juegan: sirve igual si el varón se suma después, y si se va vuelve la carta elegida. Todo
 * lo que sigue lee el `form` que sale de acá: lo que se muestra es lo que se guarda.
 *
 * La de varones se lee apenas se sabe que la carta es de esas, aunque todavía no haya un varón, y las dos quedan en memoria:
 * sumar o quitar a un jugador en la cancha no depende de la señal. Si no se pudo leer queda la elegida con su freno
 * (`problemaDelNetoSinTee`), nunca un error de cancha. Una cancha normal no lee nada de más.
 */
export function useCartaDeLaRonda(form: FormularioDeRonda, hayVaron: boolean): CartaDeLaRonda {
  const elegida = useSetupDeCancha({ courseId: form.courseId, nuevesRepetidos: form.nuevesRepetidos, hoyos: form.hoyosElegidos })
  const soloRojo = sinTeesParaElGenero(elegida.tees, 'M')
  const [busqueda, setBusqueda] = useState<Busqueda | null>(null)
  // Otra cancha suelta la búsqueda: al volver a esta se parte de cero, como su setup.
  if (busqueda && busqueda.de !== form.courseId) setBusqueda(null)
  const vigente = soloRojo && busqueda?.de === form.courseId ? busqueda : null
  const idDeVarones = vigente?.id ?? null
  // Los nueves de la ronda repetida vienen con el id de la carta en que se jugó: acá son de esta ficha. Estables, como los pide el setup.
  const nuevesRepetidos = useMemo(
    () => (idDeVarones && form.nuevesRepetidos?.courseId === form.courseId ? { ...form.nuevesRepetidos, courseId: idDeVarones } : form.nuevesRepetidos),
    [idDeVarones, form.nuevesRepetidos, form.courseId],
  )
  const deVarones = useSetupDeCancha({ courseId: idDeVarones, nuevesRepetidos, hoyos: form.hoyosElegidos })

  const { courseId } = form
  const { tees } = elegida
  const ultimo = useRef({ vigente, deVarones })
  const intentos = useRef(0)
  useEffect(() => { ultimo.current = { vigente, deVarones } })
  /** La busca, o si ya se sabe cuál es, vuelve a leer su setup. */
  const leerla = useCallback(() => {
    if (!courseId) return
    const { vigente: previa, deVarones: suya } = ultimo.current
    const intento = ++intentos.current
    if (previa?.id != null) {
      setBusqueda({ ...previa, intento, vencida: false })
      suya.reintentar()
      return
    }
    setBusqueda({ de: courseId, intento, estado: 'buscando', id: null, vencida: false })
    fetchCartaDeVarones(courseId, tees)
      // La de cualquier intento sirve; un «no» o un fallo, solo si es del último.
      .then(id => setBusqueda(b => (b?.de !== courseId || b.id || (!id && b.intento !== intento) ? b : { ...b, estado: id ? 'hallada' : 'no-hay', id })))
      .catch(err => {
        captureError(err, { context: 'ronda-libre.nueva.carta-de-varones', level: 'warning', meta: { courseId } })
        setBusqueda(b => (b?.de !== courseId || b.id || b.intento !== intento ? b : { ...b, estado: 'fallo' }))
      })
  }, [courseId, tees])
  // Una vez por carta; y de nuevo cuando se suma un varón, si lo anterior falló o no llegó a tiempo.
  useEffect(() => {
    if (!soloRojo) return
    const { vigente: previa, deVarones: suya } = ultimo.current
    const faltoLaFicha = previa?.id != null && (suya.error || (suya.cargando && previa.vencida))
    const faltoEncontrarla = previa?.estado === 'fallo' || (previa?.estado === 'buscando' && previa.vencida)
    if (!previa || (hayVaron && (faltoLaFicha || faltoEncontrarla))) leerla()
  }, [soloRojo, hayVaron, leerla])

  const intentoVigente = vigente?.intento
  useEffect(() => {
    if (!intentoVigente) return
    const plazo = setTimeout(() => {
      const { vigente: esta, deVarones: suya } = ultimo.current
      if (esta?.estado === 'hallada' && !suya.cargando && !suya.error) return
      setBusqueda(b => (b?.intento === intentoVigente ? { ...b, vencida: true } : b))
    }, PLAZO_DE_LA_CANCHA_MS)
    return () => clearTimeout(plazo)
  }, [courseId, intentoVigente])

  if (!soloRojo || !hayVaron) return { form, setup: elegida, varonesSinLeer: false }
  if (idDeVarones && !deVarones.cargando && !deVarones.error) {
    // Una sola elección de nueves para las dos fichas: sumar o quitar a un jugador no la cambia.
    const mismosNueves = elegida.loops.map(l => l.recorrido).join('|') === deVarones.loops.map(l => l.recorrido).join('|')
    return {
      form: { ...form, courseId: idDeVarones, cancha: stripGenderMarker(form.cancha), nuevesRepetidos },
      setup: mismosNueves ? { ...deVarones, recorridosElegidos: elegida.recorridosElegidos, setRecorridosElegidos: elegida.setRecorridosElegidos } : deVarones,
      varonesSinLeer: false,
    }
  }
  const noHay = vigente?.estado === 'no-hay'
  const varonesSinLeer = !!vigente && !noHay && (vigente.vencida || vigente.estado === 'fallo' || deVarones.error)
  // Mientras llega no se crea ni se corrige el tee de nadie, pero lo cargado sigue a la vista.
  if (varonesSinLeer) return { form, setup: { ...elegida, reintentar: leerla }, varonesSinLeer }
  return { form, setup: noHay ? elegida : { ...elegida, cargando: true }, varonesSinLeer }
}
