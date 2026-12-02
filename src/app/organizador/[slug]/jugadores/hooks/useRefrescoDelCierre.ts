import { useEffect, useRef } from 'react'

/** Cada cuánto se revisa, con el torneo en juego, si ya se finalizó la última tarjeta. */
export const INTERVALO_REFRESCO_CIERRE_MS = 30_000

/**
 * Con el torneo en juego, vuelve a preguntar si ya se puede cerrar (cada 30 s y al volver a la pestaña). Antes se
 * revisaba solo al cargar el panel: el organizador que lo tenía abierto en la cancha no veía «Cerrar torneo» al
 * finalizarse la última tarjeta hasta recargar (simulación LB Open 02-dic).
 */
export function useRefrescoDelCierre(enJuego: boolean, revisar: () => unknown): void {
  const revisarRef = useRef(revisar)
  useEffect(() => { revisarRef.current = revisar })

  useEffect(() => {
    if (!enJuego) return
    const visible = () => document.visibilityState === 'visible'
    const tick = () => { void revisarRef.current() }
    // Con la pestaña oculta no se consulta: al volver se revisa de inmediato.
    const id = setInterval(() => { if (visible()) tick() }, INTERVALO_REFRESCO_CIERRE_MS)
    const alVolver = () => { if (visible()) tick() }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [enJuego])
}
