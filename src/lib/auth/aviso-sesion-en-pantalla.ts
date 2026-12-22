'use client'

import { useEffect, useSyncExternalStore } from 'react'

/**
 * Lo que un scorer anuncia en pantalla para que `OfflineBanner` (en el layout, fijo arriba) se calle.
 *
 * - **Aviso de sesión** (18-nov-2026): con hoyos en el respaldo, el banner global decía "Sincronizando N hoyos…"
 *   encima del encabezado del scorer, al mismo tiempo que el scorer decía "Tu sesión se cerró… inicia sesión".
 *   Prometía algo que no iba a pasar y tapaba el aviso verdadero. Lo anuncian los tres scorers (torneo, ronda
 *   libre y grupo).
 * - **Conexión a cargo del scorer** (6-dic-2026, LB Open): el scorer de grupo y el de la salida avisan la
 *   conexión ellos mismos, en una franja sobre la barra de abajo (no mueve los + / −). Mientras están en
 *   pantalla, la franja roja global sería un segundo «Sin conexión» con otro texto y, fija arriba, tapaba el
 *   encabezado del hoyo (Fable #1000).
 */
function contador() {
  let activos = 0
  const oyentes = new Set<() => void>()
  const avisar = () => oyentes.forEach(o => o())
  const suscribir = (oyente: () => void) => {
    oyentes.add(oyente)
    return () => { oyentes.delete(oyente) }
  }
  function useAnunciar(activo: boolean): void {
    useEffect(() => {
      if (!activo) return
      activos++
      avisar()
      return () => { activos--; avisar() }
    }, [activo])
  }
  function useHay(): boolean {
    return useSyncExternalStore(suscribir, () => activos > 0, () => false)
  }
  return { useAnunciar, useHay }
}

const avisoDeSesion = contador()
const conexionPropia = contador()

/** Lo llama el aviso de sesión mientras está a la vista. */
export const useAnunciarAvisoDeSesion = avisoDeSesion.useAnunciar
export const useHayAvisoDeSesion = avisoDeSesion.useHay

/** Lo llama un scorer que avisa la conexión por su cuenta, mientras está montado. */
export const useAnunciarConexionPropia = conexionPropia.useAnunciar
export const useHayConexionPropia = conexionPropia.useHay
