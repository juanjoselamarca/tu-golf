'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  alVolver, esHoja, esVista, INICIO, loQueCorresponde, navegar, pasosHasta,
  type AccionDeNavegacion, type EstadoDeNavegacion, type Hoja, type Vista,
} from './navegacion-de-nueva-ronda'
import { useEstadoAlDia } from './useEstadoAlDia'

const PARAMETRO = 'vista'
/** Dónde va lo nuestro dentro de `history.state` (Next guarda ahí lo suyo y conserva las demás claves). */
const CLAVE = 'nuevaRonda'
/** Cuánto se espera el `popstate` de un «atrás» pedido desde la pantalla antes de volver a aceptar toques. */
const ESPERA_DEL_HISTORIAL_MS = 500

/** Lo mismo al salir con la ronda creada: más largo, porque seguir antes de que se mueva deja al jugador fuera del anotador. */
const ESPERA_AL_SALIR_MS = 1500

const siempre = () => true

/** `debajo`: cuántas entradas de «Nueva ronda» dejaron las visitas anteriores (recargar) bajo el paso 1 de esta. */
type Marca = EstadoDeNavegacion & { visita: string; debajo: number }

const marcaDe = (estado: unknown) => (estado as Record<string, Partial<Marca> | undefined> | null)?.[CLAVE]

/** Cuántas entradas de «Nueva ronda» hay debajo de la que lleva esa marca, sea de la visita que sea. */
function entradasDebajo(marca: Partial<Marca> | undefined): number {
  if (!esVista(marca?.vista)) return 0
  return (marca.debajo ?? 0) + pasosHasta({ vista: marca.vista, hoja: esHoja(marca.hoja) ? marca.hoja : null }, INICIO)
}

/** La URL de ahora con (o sin) `?vista=`; los demás parámetros quedan. El paso 1 no lleva ninguno. */
function urlDe({ vista }: EstadoDeNavegacion): string {
  const params = new URLSearchParams(window.location.search)
  if (vista === 'paso1') params.delete(PARAMETRO)
  else params.set(PARAMETRO, vista)
  const query = params.toString()
  return `${window.location.pathname}${query ? `?${query}` : ''}`
}

let salida: Promise<void> | null = null

/**
 * Con la ronda creada, vuelve a la primera entrada de «Nueva ronda» (también bajo las que dejó una recarga) para que la navegación que sigue la reemplace: si se reemplaza la del
 * paso 2, «atrás» desde el anotador cae en un formulario listo para crear otra ronda. Queda como la pantalla clásica, que
 * tiene una sola entrada (en ella esto no hace nada). `history.go` es asíncrono: se resuelve cuando el historial ya se movió.
 * Pedirla otra vez mientras tanto espera la misma: un segundo `go` saldría de la pantalla.
 */
export function irALaPrimeraEntrada(): Promise<void> {
  if (salida) return salida
  const pasos = entradasDebajo(marcaDe(window.history.state))
  if (pasos === 0) return Promise.resolve()
  salida = new Promise<void>(resolve => {
    // El primero de los dos resuelve; el otro ya no cambia nada.
    window.addEventListener('popstate', () => resolve(), { once: true })
    setTimeout(resolve, ESPERA_AL_SALIR_MS)
    window.history.go(-pasos)
  }).finally(() => { salida = null })
  return salida
}

/**
 * Qué vista de «Nueva ronda» se ve, atada al historial: el «atrás» del teléfono y el de la pantalla hacen lo mismo,
 * porque el de la pantalla ES el del teléfono (`history.go`) y la vista cambia recién en el `popstate`.
 *
 * - Abrir una vista o una hoja agrega una entrada con `pushState`, no con `router.push`: Next lo integra sin volver a
 *   pedir ni montar la página, y el formulario (que vive en memoria) no se pierde.
 * - Cada entrada lleva su vista, su hoja y la visita que la creó; `?vista=` es solo el reflejo, nunca se lee. Tras recargar quedan en el historial entradas de la
 *   visita anterior, con un formulario que ya no existe: al llegar a una de ellas se vuelve sola a la primera de todas. Así
 *   no quedan «atrás» que no hacen nada, ni un «adelante» desde el anotador que abra otra vez la ronda ya creada.
 * - `puedeMostrar` dice si la vista puede dibujar una hoja con lo elegido ahora. «Adelante» puede caer en la entrada de una que
 *   ya no: se vuelve sola a la de abajo, que es la misma vista sin hoja. Reescribir la entrada no sirve: quedarían dos iguales
 *   seguidas, y el próximo «atrás» no haría nada.
 *   `puedeEstar` dice lo mismo de una vista entera (agregar jugadores cuando ya no caben). Lo que no corresponde tampoco se abre.
 * - `entrada: 'paso2'` deja el paso 1 debajo, para que «atrás» lleve a él. Puede llegar después de montar (la última ronda se
 *   lee por red): vale una sola vez, y solo si todavía no se abrió nada.
 */
export function useVistaDeNuevaRonda({ entrada = 'paso1', puedeMostrar = siempre, puedeEstar = siempre }: {
  entrada?: 'paso1' | 'paso2'
  puedeMostrar?: (vista: Vista, hoja: Hoja) => boolean
  puedeEstar?: (vista: Vista) => boolean
} = {}) {
  const [estado, poner, leer] = useEstadoAlDia<EstadoDeNavegacion>(INICIO)
  const visita = useRef<string | null>(null)
  const debajo = useRef(0)
  const volviendoHasta = useRef(0)
  /** La pantalla ya está en su primera entrada, con la marca de esta visita. */
  const [asentada, setAsentada] = useState(false)
  const seAbrioAlgo = useRef(false)
  const corresponde = useRef({ puedeMostrar, puedeEstar })
  useLayoutEffect(() => { corresponde.current = { puedeMostrar, puedeEstar } })

  const mover = useCallback((accion: AccionDeNavegacion) => {
    if (Date.now() < volviendoHasta.current) return
    const antes = leer()
    const ahora = navegar(antes, accion)
    if (ahora === antes) return
    // Una entrada que se cerraría sola al dibujarla no se anota: el toque no haría nada y «adelante» volvería a caer en ella.
    if (pasosHasta(ahora, loQueCorresponde(ahora, corresponde.current)) > 0) return
    seAbrioAlgo.current = true
    window.history.pushState({ [CLAVE]: { ...ahora, visita: visita.current, debajo: debajo.current } }, '', urlDe(ahora))
    poner(ahora)
  }, [leer, poner])

  // Antes de pintar: quien entra directo al paso 2 no ve pasar el paso 1.
  useLayoutEffect(() => {
    const ruta = window.location.pathname
    let respaldo: ReturnType<typeof setTimeout> | undefined
    const partirDeCero = () => {
      clearTimeout(respaldo)
      // Si el navegador no se movió, la entrada puede ser de una visita anterior, con las suyas debajo: se cuentan antes de reescribirla.
      debajo.current = entradasDebajo(marcaDe(window.history.state))
      window.history.replaceState({ [CLAVE]: { ...INICIO, visita: visita.current, debajo: debajo.current } }, '', urlDe(INICIO))
      poner(previo => navegar(previo, { tipo: 'historial', a: INICIO }))
      setAsentada(true)
    }
    const volverAlInicio = () => {
      const pasos = entradasDebajo(marcaDe(window.history.state))
      if (pasos === 0) return partirDeCero()
      poner(previo => navegar(previo, { tipo: 'historial', a: INICIO }))
      volviendoHasta.current = Date.now() + ESPERA_DEL_HISTORIAL_MS
      clearTimeout(respaldo)
      respaldo = setTimeout(partirDeCero, ESPERA_DEL_HISTORIAL_MS)
      window.history.go(-pasos)
    }

    // Una sola vez por visita, aunque React monte el efecto dos veces (StrictMode).
    if (visita.current === null) {
      visita.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
      volverAlInicio()
    }

    const alMoverseElHistorial = (e: PopStateEvent) => {
      clearTimeout(respaldo)
      if (window.location.pathname !== ruta) return // Sale de «Nueva ronda»: la página se desmonta sola.
      volviendoHasta.current = 0
      const marca = marcaDe(e.state)
      // Solo se cree la marca de esta visita. Sin marca, `?vista=` no dice qué entradas hay debajo, y `volverA` saldría de
      // la pantalla; con la de otra visita, el formulario ya no existe.
      const vista = marca?.visita === visita.current && marca?.vista
      if (!esVista(vista)) return volverAlInicio()
      const hoja = esHoja(marca?.hoja) ? marca.hoja : null
      debajo.current = marca?.debajo ?? 0
      poner(previo => navegar(previo, { tipo: 'historial', a: { vista, hoja } }))
    }
    window.addEventListener('popstate', alMoverseElHistorial)
    return () => {
      clearTimeout(respaldo)
      window.removeEventListener('popstate', alMoverseElHistorial)
    }
  }, [poner])

  useLayoutEffect(() => {
    if (entrada === 'paso2' && asentada && !seAbrioAlgo.current) mover({ tipo: 'abrir', vista: 'paso2' })
  }, [entrada, asentada, mover])

  const retroceder = useCallback((pasos: number) => {
    // Un doble toque en «atrás» son dos pedidos antes del primer `popstate`: el segundo se llevaría otra vista.
    if (pasos === 0 || Date.now() < volviendoHasta.current) return
    volviendoHasta.current = Date.now() + ESPERA_DEL_HISTORIAL_MS
    window.history.go(-pasos)
  }, [])

  const visible = loQueCorresponde(estado, { puedeMostrar, puedeEstar })
  const sobran = pasosHasta(estado, visible)
  useEffect(() => { retroceder(sobran) }, [sobran, retroceder])

  return {
    vista: visible.vista,
    hoja: visible.hoja,
    /** ¿Esta vista puede mostrar esa hoja ahora? Lo que la abre se dibuja solo si puede. */
    puedeAbrir: (hoja: Hoja) => puedeMostrar(visible.vista, hoja),
    abrir: useCallback((vista: Vista) => mover({ tipo: 'abrir', vista }), [mover]),
    abrirHoja: useCallback((hoja: Hoja) => mover({ tipo: 'abrir-hoja', hoja }), [mover]),
    /** Cierra la hoja abierta o, sin hoja, vuelve a la vista anterior. En el paso 1 no hace nada: de ahí sale un enlace. */
    cerrar: useCallback(() => retroceder(alVolver(leer()) ? 1 : 0), [leer, retroceder]),
    /** Vuelve varias vistas de una vez: «Listo» de la Timba al paso 1, el invitado confirmado a la lista. */
    volverA: useCallback((vista: Vista) => retroceder(pasosHasta(leer(), { vista, hoja: null })), [leer, retroceder]),
  }
}

export type Navegacion = ReturnType<typeof useVistaDeNuevaRonda>
