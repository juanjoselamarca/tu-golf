import { useEffect, useEffectEvent } from 'react'

/** Le dice a quien la contiene si algo escrito no vale, y lo suelta al desmontarse. */
export function useAvisarBloqueo(bloquea: boolean, onBloquea: (bloquea: boolean) => void) {
  const avisar = useEffectEvent(onBloquea)
  useEffect(() => {
    if (!bloquea) return
    avisar(true)
    return () => avisar(false)
  }, [bloquea])
}
