'use client'

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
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

type Marca = EstadoDeNavegacion & { visita: string }

/** La URL de ahora con (o sin) `?vista=`; los demás parámetros quedan. El paso 1 no lleva ninguno. */
function urlDe({ vista }: EstadoDeNavegacion): string {
  const params = new URLSearchParams(window.location.search)
  if (vista === 'paso1') params.delete(PARAMETRO)
  else params.set(PARAMETRO, vista)
  const query = params.toString()
  return `${window.location.pathname}${query ? `?${query}` : ''}`
}

/**
 * Con la ronda creada, vuelve a la entrada del paso 1 para que la navegación que sigue la reemplace: si se reemplaza la del
 * paso 2, «atrás» desde el anotador cae en un formulario listo para crear otra ronda. Queda como la pantalla clásica, que
 * tiene una sola entrada (en ella esto no hace nada). `history.go` es asíncrono: se resuelve cuando el historial ya se movió.
 */
export function irALaPrimeraEntrada(): Promise<void> {
  const marca = (window.history.state as Record<string, Partial<Marca> | undefined> | null)?.[CLAVE]
  const pasos = esVista(marca?.vista) ? pasosHasta({ vista: marca.vista, hoja: esHoja(marca.hoja) ? marca.hoja : null }, INICIO) : 0
  if (pasos === 0) return Promise.resolve()
  return new Promise(resolve => {
    const seguir = () => {
      clearTimeout(plazo)
      window.removeEventListener('popstate', seguir)
      resolve()
    }
    const plazo = setTimeout(seguir, ESPERA_AL_SALIR_MS)
    window.addEventListener('popstate', seguir)
    window.history.go(-pasos)
  })
}

/**
 * Qué vista de «Nueva ronda» se ve, atada al historial: el «atrás» del teléfono y el de la pantalla hacen lo mismo,
 * porque el de la pantalla ES el del teléfono (`history.go`) y la vista cambia recién en el `popstate`.
 *
 * - Abrir una vista o una hoja agrega una entrada con `pushState`, no con `router.push`: Next lo integra sin volver a
 *   pedir ni montar la página, y el formulario (que vive en memoria) no se pierde.
 * - Cada entrada lleva su vista, su hoja y la visita que la creó; `?vista=` es solo el reflejo, nunca se lee. Tras recargar quedan en el historial entradas de la
 *   visita anterior, con un formulario que ya no existe: llegar a una de ellas muestra el paso 1, no un paso 2 vacío.
 * - `puedeMostrar` dice si la vista puede dibujar una hoja con lo elegido ahora. «Adelante» puede caer en la entrada de una que
 *   ya no: se vuelve sola a la de abajo, que es la misma vista sin hoja. Reescribir la entrada no sirve: quedarían dos iguales
 *   seguidas, y el próximo «atrás» no haría nada.
 *   `puedeEstar` dice lo mismo de una vista entera (agregar jugadores cuando ya no caben). Lo que no corresponde tampoco se abre.
 * - `entrada: 'paso2'` deja el paso 1 debajo, para que «atrás» lleve a él.
 */
export function useVistaDeNuevaRonda({ entrada = 'paso1', puedeMostrar = siempre, puedeEstar = siempre }: {
  entrada?: 'paso1' | 'paso2'
  puedeMostrar?: (vista: Vista, hoja: Hoja) => boolean
  puedeEstar?: (vista: Vista) => boolean
} = {}) {
  const [estado, poner, leer] = useEstadoAlDia<EstadoDeNavegacion>(INICIO)
  const visita = useRef<string | null>(null)
  const volviendoHasta = useRef(0)
  const corresponde = useRef({ puedeMostrar, puedeEstar })
  useLayoutEffect(() => { corresponde.current = { puedeMostrar, puedeEstar } })

  const mover = useCallback((accion: AccionDeNavegacion) => {
    if (Date.now() < volviendoHasta.current) return
    const antes = leer()
    const ahora = navegar(antes, accion)
    if (ahora === antes) return
    // Una entrada que se cerraría sola al dibujarla no se anota: el toque no haría nada y «adelante» volvería a caer en ella.
    if (pasosHasta(ahora, loQueCorresponde(ahora, corresponde.current)) > 0) return
    window.history.pushState({ [CLAVE]: { ...ahora, visita: visita.current } }, '', urlDe(ahora))
    poner(ahora)
  }, [leer, poner])

  useEffect(() => {
    const ruta = window.location.pathname
    const volverAlInicio = () => {
      window.history.replaceState({ [CLAVE]: { ...INICIO, visita: visita.current } }, '', urlDe(INICIO))
      poner(previo => navegar(previo, { tipo: 'historial', a: INICIO }))
    }

    // Una sola vez por visita, aunque React monte el efecto dos veces (StrictMode).
    if (visita.current === null) {
      visita.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
      volverAlInicio()
      if (entrada === 'paso2') mover({ tipo: 'abrir', vista: 'paso2' })
    }

    const alMoverseElHistorial = (e: PopStateEvent) => {
      if (window.location.pathname !== ruta) return // Sale de «Nueva ronda»: la página se desmonta sola.
      volviendoHasta.current = 0
      const marca = (e.state as Record<string, Partial<Marca> | undefined> | null)?.[CLAVE]
      // Solo se cree la marca de esta visita. Sin marca, `?vista=` no dice qué entradas hay debajo, y `volverA` saldría de
      // la pantalla; con la de otra visita, el formulario ya no existe.
      const vista = marca?.visita === visita.current && marca?.vista
      if (!esVista(vista)) return volverAlInicio()
      const hoja = esHoja(marca?.hoja) ? marca.hoja : null
      poner(previo => navegar(previo, { tipo: 'historial', a: { vista, hoja } }))
    }
    window.addEventListener('popstate', alMoverseElHistorial)
    return () => window.removeEventListener('popstate', alMoverseElHistorial)
  }, [entrada, mover, poner])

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
