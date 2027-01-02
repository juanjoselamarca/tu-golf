'use client'

import { useEffect, useLayoutEffect, useState } from 'react'
import { pantallaOApagado, type PantallaDeNuevaRonda } from '@/lib/interruptores'
import { createClient } from '@/lib/supabase'
import { PANTALLA_PEDIDA } from './ruta-de-nueva-ronda'

export type VarianteDeNuevaRonda = 'clasica' | 'dos-pasos'

/** Más que esto y se queda la clásica: en la cancha nadie espera a que se decida qué pantalla ver. */
export const TOPE_PARA_DECIDIR_MS = 2000

/** Qué pantalla toca, con el interruptor y el `?pantalla=` de la URL. Apagado, el parámetro no cuenta. */
export function decidirPantalla(interruptor: PantallaDeNuevaRonda, parametro: string | null): VarianteDeNuevaRonda {
  if (interruptor === 'apagado') return 'clasica'
  if (interruptor === 'a_pedido') return parametro === 'dos-pasos' ? 'dos-pasos' : 'clasica'
  return parametro === 'clasica' ? 'clasica' : 'dos-pasos'
}

/** La última que le tocó a este teléfono, solo para saber si vale la pena esperar antes de dibujar la clásica. */
const CLAVE_ULTIMA_PANTALLA = 'gp_nueva_ronda_pantalla'
const laUltimaFueLaNueva = () => {
  try { return localStorage.getItem(CLAVE_ULTIMA_PANTALLA) === 'dos-pasos' } catch { return false }
}
const recordarPantalla = (v: VarianteDeNuevaRonda) => {
  try {
    if (v === 'dos-pasos') localStorage.setItem(CLAVE_ULTIMA_PANTALLA, v)
    else localStorage.removeItem(CLAVE_ULTIMA_PANTALLA)
  } catch { /* Sin almacenamiento (Safari privado) se decide igual, sin recuerdo. */ }
}

// Con `window.location` y no `useSearchParams`: así la página no necesita un <Suspense> y se dibuja igual que hoy.
const pantallaPedida = () => new URLSearchParams(window.location.search).get(PANTALLA_PEDIDA)

async function leerInterruptor(signal: AbortSignal): Promise<PantallaDeNuevaRonda> {
  const pedir = () => fetch('/api/ronda-libre/pantalla', { cache: 'no-store', signal })
  let r = await pedir()
  // Con el token vencido (el teléfono guardado entre una ronda y otra) el servidor no sabe quién es: se renueva y se pregunta
  // otra vez, dentro del mismo tope.
  if (r.status === 401) {
    await createClient().auth.getSession()
    r = await pedir()
  }
  const cuerpo = (r.ok ? await r.json() : null) as { pantalla?: unknown } | null
  return pantallaOApagado(cuerpo?.pantalla)
}

export interface EstadoDeLaPantalla {
  variante: VarianteDeNuevaRonda
  /** Ya no cambia en esta visita. */
  decidida: boolean
  /** Falta la respuesta y la última vez tocó la nueva: se espera un momento, sin mostrar una clásica que se va a cambiar. */
  esperando: boolean
}

/**
 * Qué pantalla de «Nueva ronda» se muestra. Falla cerrado: mientras se decide, con un error o pasado el tope, la
 * clásica. Se decide una sola vez por visita: después no cambia, aunque llegue la respuesta tarde o cambie la URL. Si quien
 * ve la clásica ya tocó algo, se queda en ella: la pantalla no se cambia bajo el dedo.
 */
export function usePantallaDeNuevaRonda(): EstadoDeLaPantalla {
  const [estado, setEstado] = useState<EstadoDeLaPantalla>({ variante: 'clasica', decidida: false, esperando: false })

  // Antes de pintar, y no en el estado inicial: el servidor no sabe qué recuerda el teléfono.
  useLayoutEffect(() => {
    if (laUltimaFueLaNueva() && pantallaPedida() !== 'clasica') setEstado(e => (e.decidida ? e : { ...e, esperando: true }))
  }, [])

  useEffect(() => {
    const parametro = pantallaPedida()
    const seEspera = laUltimaFueLaNueva() && parametro !== 'clasica'
    const corte = new AbortController()
    let terminado = false
    let toco = false
    const tocar = () => { toco = true }
    window.addEventListener('click', tocar, true)
    window.addEventListener('keydown', tocar, true)
    const soltar = () => {
      clearTimeout(tope)
      window.removeEventListener('click', tocar, true)
      window.removeEventListener('keydown', tocar, true)
    }
    const decidir = (v: VarianteDeNuevaRonda) => {
      if (terminado) return
      terminado = true
      soltar()
      setEstado({ variante: v === 'dos-pasos' && toco && !seEspera ? 'clasica' : v, decidida: true, esperando: false })
    }
    const tope = setTimeout(() => { decidir('clasica'); corte.abort() }, TOPE_PARA_DECIDIR_MS)
    leerInterruptor(corte.signal)
      .then(interruptor => {
        const v = decidirPantalla(interruptor, parametro)
        if (!terminado) recordarPantalla(v)
        decidir(v)
      })
      // Sin respuesta queda la clásica. El servidor ya reporta sus fallas; la señal de la cancha no es un error.
      .catch(() => decidir('clasica'))
    return () => { terminado = true; soltar(); corte.abort() }
  }, [])

  return estado
}
