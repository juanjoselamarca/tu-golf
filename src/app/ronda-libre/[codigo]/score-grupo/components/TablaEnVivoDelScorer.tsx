'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { rutaEnVivoDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { TeamLeaderboards } from '../../components/TeamLeaderboards'
import { isSharedBallFormat } from '@/golf/formats'
import { crearHcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { fechaDeLaRonda } from '@/lib/ronda/fecha-de-la-ronda'
import type { HoleData, RondaLibre } from '@/types/ronda'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { TorneoDeLaTarjeta } from '@/lib/data/tournaments/tarjetas-que-anoto'
import TeamLeaderboard from '@/app/torneo/[slug]/en-vivo/formats/TeamLeaderboard'
import { useTablaDelTorneoEnVivo } from '../hooks/useTablaDelTorneoEnVivo'

interface TablaEnVivoDelScorerProps {
  ronda: RondaLibre
  /** Los equipos que anota este celular (con los golpes recién tocados). */
  propios: readonly EquipoDelScorer[]
  /** Los de otro celular (un celular por equipo): el scorer los relee solo, cada pocos segundos. */
  ajenos: readonly EquipoDelScorer[]
  parMap: Record<number, number>
  holeDataMap: Record<number, HoleData>
  playerHcp: Record<string, number>
  playerDisplayHcp: Record<string, number>
  /**
   * La tarjeta es de un torneo (`useRondaGrupoData.torneo`): la tabla es la del torneo entero, la del espectador (LB-15).
   * `undefined` mientras no se sabe: se muestra la de la ronda, como siempre.
   */
  torneo?: TorneoDeLaTarjeta | null
}

/**
 * Pestaña «Leaderboard» del scorer de bola compartida (scramble, foursome; Juanjo, 26-nov): la misma tabla que ve el espectador
 * (`TeamLeaderboards`, con el % de ganar del scramble), armada con lo que el scorer ya tiene. No abre otra conexión:
 * los equipos propios van con lo anotado en este celular y los ajenos con la última relectura del scorer. Solo bola
 * compartida: ahí los golpes viven en el equipo (`EquipoDelScorer.scores`); en best ball viven por jugador y la tabla
 * los leería de la ronda cargada al abrir, no de lo recién anotado (revisión Fable).
 */
/** ¿El scorer va con «Scorecard» / «Leaderboard» arriba? Timba y bola compartida; best ball no (ver arriba). */
export function scorerConPestanas(formato: string | null | undefined, esTimba: boolean): boolean {
  return esTimba || isSharedBallFormat(formato)
}

export function TablaEnVivoDelScorer(props: TablaEnVivoDelScorerProps) {
  return props.torneo
    ? <><TablaDelTorneoEnVivo slug={props.torneo.slug} /><EnlaceAlEnVivoDelTorneo slug={props.torneo.slug} /></>
    : <TablaDeLaRonda {...props} />
}

const TEXTO_AVISO = { padding: '24px 12px', textAlign: 'center', fontSize: '14px', color: 'var(--text-2)' } as const

/**
 * Tarjeta de un torneo: TODAS las parejas, con el mismo board y la misma ruta (`/live`) que el espectador. Lo recién
 * anotado aparece cuando el servidor lo arma (≤ 15 s); el total de la propia pareja está en su tarjeta.
 */
export const COPY_VER_EN_VIVO_COMPLETO = 'Ver el en vivo completo →'

/**
 * La salida del scorer hacia el espectador: el en vivo del torneo, que en un evento trae las pestañas de los DOS torneos.
 * El link del evento deja al anotador directo en su tarjeta: sin esto no tendría cómo mirar la otra competencia.
 */
export function EnlaceAlEnVivoDelTorneo({ slug }: { slug: string }) {
  return (
    <p style={{ margin: '12px 0 0', textAlign: 'center' }}>
      <Link href={rutaEnVivoDelTorneo(slug)} data-testid="scorer-ver-en-vivo"
        style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', fontSize: '15px', fontWeight: 600, color: 'var(--brand-on-bg)' }}>
        {COPY_VER_EN_VIVO_COMPLETO}
      </Link>
    </p>
  )
}

export function TablaDelTorneoEnVivo({ slug }: { slug: string }) {
  const tabla = useTablaDelTorneoEnVivo(slug, true)
  if (tabla.estado === 'cargando') return <p role="status" style={TEXTO_AVISO}>Cargando la tabla del torneo…</p>
  if (tabla.estado === 'sin_tabla') return <p role="status" style={TEXTO_AVISO}>No pudimos cargar la tabla del torneo. Reintentando…</p>
  return (
    <div>
      {tabla.equiposNoDisponibles && (
        <p role="status" style={{ ...TEXTO_AVISO, padding: '0 4px 8px', textAlign: 'left', fontSize: '13px' }}>
          {tabla.teams.length > 0
            ? `No pudimos actualizar la tabla; se muestra la de las ${new Date(tabla.armadoEn).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })}.`
            : 'No pudimos cargar la tabla del torneo. Reintentando…'}
        </p>
      )}
      {tabla.teams.length === 0 && !tabla.equiposNoDisponibles
        ? <p style={TEXTO_AVISO}>La tabla aparece cuando el torneo tenga parejas en juego.</p>
        : <TeamLeaderboard teams={tabla.teams} holeCount={tabla.holeCount} />}
      <p style={{ margin: '8px 4px 0', fontSize: '13px', color: 'var(--text-2)' }}>Todas las parejas del torneo. Se actualiza sola.</p>
    </div>
  )
}

function TablaDeLaRonda({ ronda, propios, ajenos, parMap, holeDataMap, playerHcp, playerDisplayHcp }: TablaEnVivoDelScorerProps) {
  const [expandido, setExpandido] = useState<string | null>(null)
  const equipos = useMemo(() => {
    const propiosIds = new Set(propios.map(e => e.id))
    return [...propios, ...ajenos.filter(e => !propiosIds.has(e.id))]
  }, [propios, ajenos])
  const siMap = useMemo(() => {
    const m: Record<number, number> = {}
    for (const [h, d] of Object.entries(holeDataMap)) if (d?.stroke_index != null) m[Number(h)] = d.stroke_index
    return m
  }, [holeDataMap])
  // El scorer leyó los perfiles con sesión: el HCP que muestra la tarjeta es el mismo que va acá. `sinIndice` va
  // vacío porque solo best ball pinta HCP individual y esta tabla es de bola compartida (`scorerConPestanas`).
  const hcpAMostrar = useMemo(
    () => crearHcpAMostrar(ronda.ronda_libre_jugadores, playerDisplayHcp, [], 'todos'),
    [ronda.ronda_libre_jugadores, playerDisplayHcp],
  )
  if (equipos.length === 0 || Object.keys(parMap).length === 0) {
    return <p style={{ padding: '24px 12px', textAlign: 'center', fontSize: '14px', color: 'var(--text-2)' }}>La tabla aparece cuando haya equipos en la ronda.</p>
  }
  return (
    <TeamLeaderboards
      ronda={ronda}
      equipos={equipos}
      parMap={parMap}
      siMap={siMap}
      courseHcpMap={playerHcp}
      hcpAMostrar={hcpAMostrar}
      fechaDisplay={fechaDeLaRonda(ronda.fecha)}
      expandedTeam={expandido}
      onToggleTeam={(id) => setExpandido(prev => prev === id ? null : id)}
      enVivo
    />
  )
}
