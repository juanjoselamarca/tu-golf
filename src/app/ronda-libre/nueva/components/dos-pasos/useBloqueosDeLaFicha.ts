import { useCallback, useState } from 'react'

/** Cuántos campos de la ficha tienen algo que no vale. Cada uno avisa al empezar y al corregirse (`useAvisarBloqueo`). */
export function useBloqueosDeLaFicha() {
  const [cuantos, setCuantos] = useState(0)
  return [cuantos > 0, useCallback((b: boolean) => setCuantos(n => n + (b ? 1 : -1)), [])] as const
}
