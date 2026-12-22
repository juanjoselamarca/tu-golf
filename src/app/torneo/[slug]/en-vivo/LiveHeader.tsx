'use client'

// src/app/torneo/[slug]/en-vivo/LiveHeader.tsx
// Cabecera del marcador en vivo. Delega en <TorneoHeader> (fuente única de la
// identidad visual del torneo) — antes tenía su propia maqueta + FORMAT_LABEL
// hardcodeado (duplicaba src/golf/formats). Ahora solo aporta la "última
// actualización" y el vocabulario de organizador (quien corre el torneo).

import { useState, useEffect, useCallback } from 'react'
import type { LiveTournament } from './types'
import type { ProgresoEnVivo } from './progreso-en-vivo'
import type { StatusAudience } from '@/golf/tournament-status'
import { TorneoHeader } from '@/components/torneo/TorneoHeader'
import { useShare } from '@/components/share/useShare'
import { enlacesDeTorneo } from '@/components/ronda/OpcionesParaCompartir'
import { FollowTournamentButton } from '@/components/torneo/FollowTournamentButton'

/* ── ConnectionStatus — indicador de conectividad en vivo ── */
function ConnectionStatus({ empezado }: { empezado: boolean }) {
  const [online, setOnline] = useState(true)

  useEffect(() => {
    // Sync initial state on mount (SSR-safe: defaults to true)
    setOnline(navigator.onLine)
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '6px',
      fontSize: '13px', fontWeight: 500, letterSpacing: '0.02em',
      color: !online ? 'var(--status-closed-fg)' : empezado ? 'var(--status-live-fg)' : 'var(--text-2)',
    }}>
      <div style={{
        width: '8px', height: '8px', borderRadius: '50%',
        background: !online ? 'var(--status-closed-fg)' : empezado ? 'var(--status-live-fg)' : 'var(--text-3)',
        boxShadow: online && empezado ? '0 0 4px rgba(22,163,106,0.4)' : 'none',
        animation: online && empezado ? 'livePulse 2s ease-in-out infinite' : 'none',
      }} />
      {/* Sin un hoyo jugado no hay nada en vivo todavía: el punto verde pulsando al lado de «0 de 6» mentía. */}
      {!online ? 'Sin conexión' : empezado ? 'En vivo' : 'Por comenzar'}
    </div>
  )
}

export interface LiveHeaderProps {
  tournament: LiveTournament
  lastUpdate: number
  /** Organizador o espectador (por defecto espectador). */
  audiencia?: StatusAudience
  /** Cuántos terminaron su ronda (THRU = "F"): jugadores, o equipos en un formato de equipos. */
  progreso?: ProgresoEnVivo
  /** ¿Alguien jugó ya un hoyo? Sin eso el indicador dice «Por comenzar» en vez de «En vivo». */
  empezado?: boolean
  /** The tournament can be followed now (`canFollowNow`): «Seguir» in its own row, wide enough for every state. */
  followable?: boolean
}

function formatLastUpdate(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000))
  if (diffSec < 5) return 'recién actualizado'
  if (diffSec < 60) return `actualizado hace ${diffSec}s`
  const diffMin = Math.round(diffSec / 60)
  if (diffMin < 60) return `actualizado hace ${diffMin} min`
  const hh = String(new Date(ts).getHours()).padStart(2, '0')
  const mm = String(new Date(ts).getMinutes()).padStart(2, '0')
  return `actualizado ${hh}:${mm}`
}

function LiveShareButton({ tournament }: { tournament: LiveTournament }) {
  const { share, isSharing } = useShare()
  const [toast, setToast] = useState(false)

  const handleShare = useCallback(async () => {
    // La página pública del torneo, no /en-vivo: quien recibe el link sin cuenta no cae en el login.
    const result = await share(enlacesDeTorneo(tournament.slug, tournament.name).seguir)
    if (result.ok && (result.method === 'clipboard' || result.method === 'download')) {
      setToast(true)
      setTimeout(() => setToast(false), 2000)
    }
  }, [share, tournament.slug, tournament.name])

  return (
    <button
      type="button"
      onClick={handleShare}
      disabled={isSharing}
      aria-label="Compartir leaderboard"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        background: toast ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.08)',
        border: `1px solid ${toast ? 'rgba(34,197,94,0.3)' : 'rgba(255,255,255,0.12)'}`,
        color: toast ? 'var(--status-live-fg)' : 'rgba(255,255,255,0.8)',
        padding: '10px',
        borderRadius: '10px',
        fontSize: '13px',
        fontWeight: 600,
        cursor: isSharing ? 'wait' : 'pointer',
        transition: 'all 200ms',
        minWidth: '44px',
        minHeight: '44px',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
        <polyline points="16 6 12 2 8 6" />
        <line x1="12" y1="2" x2="12" y2="15" />
      </svg>
    </button>
  )
}

export default function LiveHeader({ tournament, lastUpdate, audiencia = 'player', progreso, empezado = true, followable = false }: LiveHeaderProps) {
  const showProgress = progreso != null && progreso.total > 0

  return (
    <div>
      <TorneoHeader
        name={tournament.name}
        format={tournament.format}
        modo={tournament.modo}
        torneo={{ status: tournament.status, date_start: tournament.date_start, date_end: tournament.date_end }}
        courseName={tournament.course_name}
        holeCount={tournament.hole_count}
        // Sólo si la vista muestra el Stableford (un neto sin sesión se ve en golpes): nunca «puntos propios» sobre golpes.
        puntosPropios={!!tournament.puntosPropios && tournament.format === 'stableford'}
        audience={audiencia}
        vista="ficha"
        note={formatLastUpdate(lastUpdate)}
        right={<LiveShareButton tournament={tournament} />}
        footer={followable ? (onDark) => <FollowTournamentButton follow={{ slug: tournament.slug }} variant={onDark ? 'onDark' : 'full'} /> : undefined}
      />
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '0 4px',
        marginTop: '4px',
      }}>
        {/* Progress indicator */}
        {showProgress && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            fontSize: '13px', color: 'var(--text-3)',
            fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
          }}>
            <span>
              {progreso.texto}
            </span>
            {/* Mini progress bar */}
            <div style={{
              width: '60px', height: '4px',
              borderRadius: '2px',
              background: 'var(--border)',
              overflow: 'hidden',
            }}>
              <div style={{
                width: `${(progreso.completados / progreso.total) * 100}%`,
                height: '100%',
                borderRadius: '2px',
                background: 'var(--brand-gold)',
                transition: 'width 300ms ease',
              }} />
            </div>
          </div>
        )}
        {!showProgress && <div />}
        {/* Sin torneo en curso no hay nada «en vivo»: el indicador mentiría sobre una copa ya decidida. */}
        {tournament.live && <ConnectionStatus empezado={empezado} />}
      </div>
    </div>
  )
}
