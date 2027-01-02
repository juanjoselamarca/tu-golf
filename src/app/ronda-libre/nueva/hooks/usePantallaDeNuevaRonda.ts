'use client'

import { useEffect, useState } from 'react'
import { pantallaOApagado, type PantallaDeNuevaRonda } from '@/lib/interruptores'

export type VarianteDeNuevaRonda = 'clasica' | 'dos-pasos'

/** Más que esto y se queda la clásica: en la cancha nadie espera a que se decida qué pantalla ver. */
export const TOPE_PARA_DECIDIR_MS = 2000

/** Qué pantalla toca, con el interruptor y el `?pantalla=` de la URL. Apagado, el parámetro no cuenta. */
export function decidirPantalla(interruptor: PantallaDeNuevaRonda, parametro: string | null): VarianteDeNuevaRonda {
  if (interruptor === 'apagado') return 'clasica'
  if (interruptor === 'a_pedido') return parametro === 'dos-pasos' ? 'dos-pasos' : 'clasica'
  return parametro === 'clasica' ? 'clasica' : 'dos-pasos'
}

/**
 * Qué pantalla de «Nueva ronda» se muestra. Falla cerrado: mientras se decide, con un error o pasado el tope, la
 * clásica. Se decide una sola vez por visita: después no cambia, aunque llegue la respuesta tarde o cambie la URL.
 */
export function usePantallaDeNuevaRonda(): VarianteDeNuevaRonda {
  const [variante, setVariante] = useState<VarianteDeNuevaRonda>('clasica')

  useEffect(() => {
    // Con `window.location` y no `useSearchParams`: así la página no necesita un <Suspense> y se dibuja igual que hoy.
    const parametro = new URLSearchParams(window.location.search).get('pantalla')
    const corte = new AbortController()
    const tope = setTimeout(() => corte.abort(), TOPE_PARA_DECIDIR_MS)
    fetch('/api/ronda-libre/pantalla', { cache: 'no-store', signal: corte.signal })
      .then(async r => {
        const cuerpo = (r.ok ? await r.json() : null) as { pantalla?: unknown } | null
        if (!corte.signal.aborted) setVariante(decidirPantalla(pantallaOApagado(cuerpo?.pantalla), parametro))
      })
      .catch(() => { /* Sin respuesta queda la clásica. El servidor ya reporta sus fallas; la señal de la cancha no es un error. */ })
      .finally(() => clearTimeout(tope))
    return () => { clearTimeout(tope); corte.abort() }
  }, [])

  return variante
}
