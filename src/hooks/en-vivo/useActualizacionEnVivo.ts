'use client'

/**
 * src/hooks/en-vivo/useActualizacionEnVivo.ts
 *
 * Decide si una actualización de un leaderboard en vivo se anima (base compartida Ryder / Padre-Hijo, ESPEC.md §0).
 *
 * Recibe el dato tal como lo entrega el polling (cada respuesta es un objeto nuevo) y su huella (texto que cambia
 * solo si cambia lo que se ve). Devuelve el dato que hay que pintar (`actual`), el que se veía antes de la última
 * actualización con cambios (`anterior`, para flechas y para saber qué cambió), si esa actualización se anima
 * (`animar`) y `version`, que sube una vez por actualización con cambios: todos los cambios de una misma respuesta
 * comparten version (se animan juntos) y sirve de `key` para reiniciar las animaciones CSS.
 *
 * Quieto (animar = false):
 * - el primer dato (abrir la pantalla): `anterior` = null;
 * - la primera respuesta tras volver a la app (`visibilitychange`, `pageshow` desde bfcache) o tras un cambio de
 *   red (`online` / `offline`): se pone al día sin reproducir lo que pasó mientras no se miraba;
 * - una respuesta que llega tras un hueco largo (`FACTOR_DE_HUECO_SIN_SENAL` × intervalo): se perdió la señal sin
 *   que el navegador avisara.
 *
 * Se pinta `actual` (no el dato recibido): el cambio de dato y su animación llegan en el mismo cuadro (efecto de
 * layout), sin un cuadro con el valor nuevo antes de que la cifra empiece a correr.
 *
 * Solo presentación: si la huella falla, el dato se muestra igual, quieto.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { actualizacionAnimable } from '@/lib/en-vivo/transiciones'

const useEfectoDeLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

export interface ActualizacionEnVivo<T> {
  actual: T
  anterior: T | null
  animar: boolean
  version: number
}

export function useActualizacionEnVivo<T>(
  dato: T,
  huella: (d: T) => string,
  { intervaloMs, habilitado = true, ahora = () => Date.now() }: {
    /** Intervalo del polling que trae el dato. */
    intervaloMs: number
    /** false = nunca anima (vista cerrada, portada): el dato se pinta tal cual. */
    habilitado?: boolean
    /** Reloj (tests). */
    ahora?: () => number
  },
): ActualizacionEnVivo<T> {
  const [estado, setEstado] = useState<ActualizacionEnVivo<T>>({ actual: dato, anterior: null, animar: false, version: 0 })
  /** Hora de la última respuesta recibida (null = aún no se monta). */
  const ultimaRespuesta = useRef<number | null>(null)
  /** Huella de lo que se ve; undefined = aún no se calcula (se calcula al montar). */
  const huellaVista = useRef<string | null | undefined>(undefined)
  const ponerseAlDia = useRef(false)
  const datoVisto = useRef(dato)

  useEffect(() => {
    const alDia = () => { ponerseAlDia.current = true }
    const alCambiarVisibilidad = () => { alDia() }
    const alMostrar = (e: PageTransitionEvent) => { if (e.persisted) alDia() }
    document.addEventListener('visibilitychange', alCambiarVisibilidad)
    window.addEventListener('pageshow', alMostrar)
    window.addEventListener('online', alDia)
    window.addEventListener('offline', alDia)
    return () => {
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
      window.removeEventListener('pageshow', alMostrar)
      window.removeEventListener('online', alDia)
      window.removeEventListener('offline', alDia)
    }
  }, [])

  useEfectoDeLayout(() => {
    if (ultimaRespuesta.current == null) {
      // Montaje: el primer dato se ve quieto; desde acá se mide el hueco hasta la próxima respuesta.
      ultimaRespuesta.current = ahora()
      huellaVista.current = seguro(huella, dato)
      return
    }
    if (dato === datoVisto.current) return
    datoVisto.current = dato
    const t = ahora()
    const hueco = t - ultimaRespuesta.current
    ultimaRespuesta.current = t
    const alDia = ponerseAlDia.current
    ponerseAlDia.current = false
    const nueva = seguro(huella, dato)
    const cambio = nueva == null || nueva !== huellaVista.current
    huellaVista.current = nueva
    if (!cambio) {
      // La misma foto (otra respuesta del polling): se pinta el objeto nuevo sin tocar flechas ni animaciones.
      setEstado((e) => ({ ...e, actual: dato }))
      return
    }
    const animar = habilitado && nueva != null && actualizacionAnimable({ primera: false, ponerseAlDia: alDia, huecoMs: hueco, intervaloMs })
    setEstado((e) => ({ actual: dato, anterior: e.actual, animar, version: e.version + 1 }))
  }, [dato, habilitado, intervaloMs, huella, ahora])

  return estado
}

function seguro<T>(huella: (d: T) => string, dato: T): string | null {
  try {
    return huella(dato)
  } catch {
    return null
  }
}
