'use client'

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { Tournament } from '../types'

export interface ProgresoDelLote { van: number; total: number }

interface ContextoDelPanel {
  tournament: Tournament
  /** Los grupos ya se leyeron al menos una vez: antes, `groups = []` no significa «sin grupos». */
  gruposLeidos: boolean
  marcarGruposLeidos: () => void
  /** Sube cada vez que algo fuera de `useGroups` escribió grupos: él los relee. */
  versionDeGrupos: number
  avisarCambioDeGrupos: () => void
  /** Los nombres ya inscritos: pegar la lista dos veces no los duplica. */
  inscritos: string[]
  setInscritos: (nombres: string[]) => void
  /** Un lote en curso («Agregando 40 de 100»): con cien jugadores toma un rato. null = ninguno. */
  progresoDelLote: ProgresoDelLote | null
  setProgresoDelLote: (p: ProgresoDelLote | null) => void
  /** Dónde va la caja de pegar la lista en un torneo sin inscritos (la dibuja `AgregarJugadorSheet`, dueño del alta). */
  huecoDeLaLista: HTMLElement | null
  setHuecoDeLaLista: (el: HTMLElement | null) => void
  /** Un lote a medias o con líneas que no entraron: la caja sigue ahí aunque ya haya inscritos. */
  listaPendiente: boolean
  setListaPendiente: (v: boolean) => void
}

const Contexto = createContext<ContextoDelPanel | null>(null)

/** El torneo que se prepara, para las piezas del panel que lo necesitan entero (armar los grupos desde Inscritos). */
export function ProveedorDelPanel({ tournament, children }: { tournament: Tournament; children: ReactNode }) {
  const [gruposLeidos, setGruposLeidos] = useState(false)
  const [versionDeGrupos, setVersion] = useState(0)
  const [inscritos, setInscritos] = useState<string[]>([])
  const [progresoDelLote, setProgresoDelLote] = useState<ProgresoDelLote | null>(null)
  const [huecoDeLaLista, setHuecoDeLaLista] = useState<HTMLElement | null>(null)
  const [listaPendiente, setListaPendiente] = useState(false)
  const marcarGruposLeidos = useCallback(() => setGruposLeidos(true), [])
  const avisarCambioDeGrupos = useCallback(() => setVersion((v) => v + 1), [])
  const valor = useMemo(
    () => ({
      tournament, gruposLeidos, marcarGruposLeidos, versionDeGrupos, avisarCambioDeGrupos, inscritos, setInscritos,
      progresoDelLote, setProgresoDelLote, huecoDeLaLista, setHuecoDeLaLista, listaPendiente, setListaPendiente,
    }),
    [tournament, gruposLeidos, marcarGruposLeidos, versionDeGrupos, avisarCambioDeGrupos, inscritos, progresoDelLote, huecoDeLaLista, listaPendiente])
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

/** Los tees de la cancha y el que hereda el alta, para la lista pegada (su formulario no los recibe). */
interface TeesDelAlta { courseTees: CourseTeeRow[]; teeId: string | null }
const SIN_TEES: TeesDelAlta = { courseTees: [], teeId: null }
const ContextoDeTees = createContext<TeesDelAlta>(SIN_TEES)
export const ProveedorDeTeesDelAlta = ContextoDeTees.Provider
export const useTeesDelAlta = () => useContext(ContextoDeTees)

/** true dentro de la caja de la pestaña Inscritos: se pinta sola, sin pasar por «Agregar jugador». */
export const EnLaPestana = createContext(false)

/** null fuera del panel (una pieza montada sola). */
export const useContextoDelPanel = () => useContext(Contexto)
