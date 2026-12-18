'use client'

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { resolveFormatoJuego } from '@/golf/formats'
import { esCopaPorEquipos } from '@/golf/torneo/copa-por-equipos'
import { canchaDeLosTeesDelTorneo } from '@/golf/tournament-rounds'
import type { TorneoParaTraer } from '@/lib/data/tournaments/traer-inscritos'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import type { Category, Tournament } from '../types'
import type { LineaDeLaLista, ResultadoDeInscribir } from './listaPegada'

export interface ProgresoDelLote { van: number; total: number }

/** Inscribe un lote; `categoria` es la de las líneas que no traen la suya. */
type AltaDeLote = (entradas: LineaDeLaLista[], categoria: string) => Promise<ResultadoDeInscribir>

interface ContextoDelPanel {
  tournament: Tournament
  categorias: readonly Category[]
  /** Match play entre dos equipos: cada alta necesita saber el suyo. */
  esCopa: boolean
  /** Otros torneos del organizador cuyos inscritos se pueden traer a este. */
  torneosParaTraer: readonly TorneoParaTraer[]
  /** Los tees de la cancha todavía se están leyendo (`useTees`): agregar una lista ahora dejaría a todos sin tee. */
  leyendoTees: boolean
  setLeyendoTees: (v: boolean) => void
  /** La publica `usePlayers`, dueño del alta; null antes de montarse. */
  altaDeLote: RefObject<AltaDeLote | null>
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
  /** Dónde va «Traer jugadores de otro torneo» en la pestaña: al final, después de «Agregar jugador» (es la alternativa). */
  huecoDeTraer: HTMLElement | null
  setHuecoDeTraer: (el: HTMLElement | null) => void
  /** Un lote a medias o con líneas que no entraron: la caja sigue ahí aunque ya haya inscritos. */
  listaPendiente: boolean
  setListaPendiente: (v: boolean) => void
}

const SIN_CATEGORIAS: readonly Category[] = []
const SIN_TORNEOS: readonly TorneoParaTraer[] = []
const Contexto = createContext<ContextoDelPanel | null>(null)

/** El torneo que se prepara, para las piezas del panel que lo necesitan entero (armar los grupos desde Inscritos). */
export function ProveedorDelPanel({ tournament, categorias = SIN_CATEGORIAS, torneosParaTraer = SIN_TORNEOS, children }: {
  tournament: Tournament
  categorias?: readonly Category[]
  torneosParaTraer?: readonly TorneoParaTraer[]
  children: ReactNode
}) {
  const altaDeLote = useRef<AltaDeLote | null>(null)
  const esCopa = esCopaPorEquipos(resolveFormatoJuego(tournament), categorias)
  // Con cancha, se parte leyendo (como `cargados` de `useTees`): el aviso lo publica un efecto que corre después de que
  // la lista para pegar ya se ve, y entre medio «Agregar N» quedaba habilitado sin el tee por elegir (e2e «Agregar 24»).
  const [leyendoTees, setLeyendoTees] = useState(() => canchaDeLosTeesDelTorneo(tournament) != null)
  const [gruposLeidos, setGruposLeidos] = useState(false)
  const [versionDeGrupos, setVersion] = useState(0)
  const [inscritos, setInscritos] = useState<string[]>([])
  const [progresoDelLote, setProgresoDelLote] = useState<ProgresoDelLote | null>(null)
  const [huecoDeLaLista, setHuecoDeLaLista] = useState<HTMLElement | null>(null)
  const [huecoDeTraer, setHuecoDeTraer] = useState<HTMLElement | null>(null)
  const [listaPendiente, setListaPendiente] = useState(false)
  const marcarGruposLeidos = useCallback(() => setGruposLeidos(true), [])
  const avisarCambioDeGrupos = useCallback(() => setVersion((v) => v + 1), [])
  const valor = useMemo(
    () => ({
      tournament, categorias, esCopa, torneosParaTraer, leyendoTees, setLeyendoTees, altaDeLote, gruposLeidos, marcarGruposLeidos, versionDeGrupos, avisarCambioDeGrupos, inscritos, setInscritos,
      progresoDelLote, setProgresoDelLote, huecoDeLaLista, setHuecoDeLaLista, huecoDeTraer, setHuecoDeTraer, listaPendiente, setListaPendiente,
    }),
    [tournament, categorias, esCopa, torneosParaTraer, leyendoTees, gruposLeidos, marcarGruposLeidos, versionDeGrupos, avisarCambioDeGrupos, inscritos, progresoDelLote, huecoDeLaLista, huecoDeTraer, listaPendiente])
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
