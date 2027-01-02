'use client'

// La demo del hero: el estado y los relojes. Las cuentas y lo que dice el renglón salen de `partida.ts`.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { usePostHog } from 'posthog-js/react'
import { captureError } from '@/lib/error-tracking'
import { GALERIA_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'
import { imagenDelResultado, misGolpes, PAR_POR_HOYO, ULTIMO, type Golpes, type Pantalla } from './partida'

/** Cuánto después de ver el teléfono termina Tiger. */
export const TIGER_TERMINA_MS = 1800
/** Entre finalizar y la tabla final: alcanza a verse la tabla en vivo con tu 18. */
export const CIERRE_MS = 800
/** Si la imagen no está lista en este rato se avisa; si llega después, igual se muestra. */
export const ESPERA_IMAGEN_MS = 12_000
const NUMERO_MS = 150
/** Green al atardecer, con el cielo arriba para el título. */
const FOTO = GALERIA_DE_PORTADA.find((f) => f.src.includes('02-green-atardecer')) ?? GALERIA_DE_PORTADA[0]

export type ImagenDeLaDemo = { estado: 'armando' | 'demora' | 'fallo' } | { estado: 'lista'; url: string }
const ARMANDO: ImagenDeLaDemo = { estado: 'armando' }

/** El generador se baja recién al finalizar: no pesa en la entrada. */
async function armarImagen(golpes: Golpes): Promise<string> {
  const [{ generarImagen }, { cargarFotoDeLaGaleria }] = await Promise.all([import('@/lib/share-card/generar'), import('@/lib/share-card/foto')])
  const foto = await cargarFotoDeLaGaleria(FOTO)
  return URL.createObjectURL(await generarImagen(imagenDelResultado(golpes), foto, 'tarjeta'))
}

export function usePartidaDel18(telefono: RefObject<HTMLElement | null>) {
  const posthog = usePostHog()
  const [pantalla, setPantalla] = useState<Pantalla>('tabla')
  const [anotados, setAnotados] = useState<Golpes>({})
  const [hoyo, setHoyo] = useState(ULTIMO)
  const [numeroCambia, setNumeroCambia] = useState(false)
  const [tigerTermino, setTigerTermino] = useState(false)
  const [finalizada, setFinalizada] = useState(false)
  const [cerrada, setCerrada] = useState(false)
  const [imagen, setImagen] = useState<ImagenDeLaDemo>(ARMANDO)
  const relojes = useRef<ReturnType<typeof setTimeout>[]>([])
  const url = useRef<string | null>(null)
  /** Una imagen de la vuelta anterior que termina tarde no se muestra. */
  const vuelta = useRef(0)

  const luego = useCallback((f: () => void, ms: number) => { relojes.current.push(setTimeout(f, ms)) }, [])
  const soltar = useCallback(() => {
    vuelta.current += 1
    relojes.current.forEach(clearTimeout)
    relojes.current = []
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = null
  }, [])
  useEffect(() => soltar, [soltar])

  // Tiger termina cuando el teléfono ya se ve: si no, en el celular pasaría fuera de la pantalla.
  useEffect(() => {
    const caja = telefono.current
    if (!caja) return
    let reloj: ReturnType<typeof setTimeout> | undefined
    const partir = () => { reloj ??= setTimeout(() => setTigerTermino(true), TIGER_TERMINA_MS) }
    if (typeof IntersectionObserver === 'undefined') { partir(); return () => clearTimeout(reloj) }
    const ojo = new IntersectionObserver((vistas) => { if (vistas.some((v) => v.isIntersecting)) { ojo.disconnect(); partir() } }, { threshold: 0.35 })
    ojo.observe(caja)
    return () => { ojo.disconnect(); clearTimeout(reloj) }
  }, [telefono])

  /** Al anotador. Con la ronda cerrada parte de nuevo; si no, sigue donde quedó. */
  const jugar = useCallback(() => {
    if (finalizada) {
      soltar()
      setAnotados({})
      setFinalizada(false)
      setCerrada(false)
      setImagen(ARMANDO)
      setHoyo(ULTIMO)
    }
    setTigerTermino(true)
    setPantalla('anotar')
  }, [finalizada, soltar])

  const marcar = (golpes: number) => {
    setAnotados({ ...anotados, [hoyo]: golpes })
    setNumeroCambia(true)
    luego(() => setNumeroCambia(false), NUMERO_MS)
  }

  const finalizar = () => {
    const finales = { ...anotados, [ULTIMO]: anotados[ULTIMO] ?? PAR_POR_HOYO[ULTIMO] }
    setAnotados(finales)
    setFinalizada(true)
    setPantalla('tabla')
    luego(() => setCerrada(true), CIERRE_MS)
    posthog?.capture('home_demo_finalizada', { golpes_en_el_18: finales[ULTIMO] })
    const esta = ++vuelta.current
    let respondio = false
    luego(() => {
      if (respondio) return
      setImagen({ estado: 'demora' })
      captureError(new Error('La imagen de la demo se demoró demasiado'), { context: 'home.demo.imagen' })
    }, ESPERA_IMAGEN_MS)
    armarImagen(misGolpes(finales)).finally(() => { respondio = true }).then(
      (nueva) => {
        if (vuelta.current !== esta) { URL.revokeObjectURL(nueva); return }
        url.current = nueva
        setImagen({ estado: 'lista', url: nueva })
      },
      (error) => {
        if (vuelta.current !== esta) return
        setImagen({ estado: 'fallo' })
        captureError(error, { context: 'home.demo.imagen' })
      },
    )
  }

  return { pantalla, setPantalla, anotados, mios: misGolpes(anotados), hoyo, setHoyo, numeroCambia, tigerTermino, finalizada, cerrada, imagen, jugar, marcar, finalizar }
}
