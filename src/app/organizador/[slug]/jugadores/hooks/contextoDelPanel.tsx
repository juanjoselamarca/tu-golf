'use client'

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Tournament } from '../types'

interface ContextoDelPanel {
  tournament: Tournament
  /** Los grupos ya se leyeron al menos una vez: antes, `groups = []` no significa «sin grupos». */
  gruposLeidos: boolean
  marcarGruposLeidos: () => void
  /** Sube cada vez que algo fuera de `useGroups` escribió grupos: él los relee. */
  versionDeGrupos: number
  avisarCambioDeGrupos: () => void
}

const Contexto = createContext<ContextoDelPanel | null>(null)

/** El torneo que se prepara, para las piezas del panel que lo necesitan entero (armar los grupos desde Inscritos). */
export function ProveedorDelPanel({ tournament, children }: { tournament: Tournament; children: ReactNode }) {
  const [gruposLeidos, setGruposLeidos] = useState(false)
  const [versionDeGrupos, setVersion] = useState(0)
  const marcarGruposLeidos = useCallback(() => setGruposLeidos(true), [])
  const avisarCambioDeGrupos = useCallback(() => setVersion((v) => v + 1), [])
  const valor = useMemo(
    () => ({ tournament, gruposLeidos, marcarGruposLeidos, versionDeGrupos, avisarCambioDeGrupos }),
    [tournament, gruposLeidos, marcarGruposLeidos, versionDeGrupos, avisarCambioDeGrupos])
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

/** null fuera del panel (una pieza montada sola). */
export const useContextoDelPanel = () => useContext(Contexto)
