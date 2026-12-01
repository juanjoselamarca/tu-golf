/* eslint-disable @next/next/no-img-element */
// src/app/torneo/[slug]/components/TournamentHeader.tsx
//
// Header del torneo publico: foto de portada (opcional, entera y sin texto encima) +
// <TorneoHeader> (fuente unica de la identidad visual del torneo, compartida con
// /en-vivo y scoring) + codigo de inscripcion.

import { TorneoHeader } from '@/components/torneo/TorneoHeader'
import { badgeDelTorneo } from '@/golf/tournament-status'
import type { TorneoConFechas } from '@/golf/tournament-live-status'
import { TournamentShareButton } from './TournamentShareButton'

export interface TournamentHeaderProps {
  tournamentName: string
  courseName: string | null
  totalHoyos: number
  /** Clave de formato (formato_juego); el label lo resuelve TorneoHeader. */
  format: string
  modo: 'gross' | 'neto'
  /** Vista pública "solo bruto": ver `TorneoHeader.clasificacionBruta`. */
  clasificacionBruta?: boolean
  /** Status + fechas: el estado que se muestra sale de `estadoDelTorneo`. */
  torneo: TorneoConFechas
  dateDisplay: string
  coverImageUrl: string | null
  codigo: string | null
  slug: string
}

export function TournamentHeader(props: TournamentHeaderProps) {
  const { tournamentName, courseName, totalHoyos, format, modo, clasificacionBruta, torneo, dateDisplay, coverImageUrl, codigo, slug } = props

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '16px 16px 0' }}>
      {/* Portada entera, sin texto encima. La portada suele ser el afiche del torneo (con horarios y
          logos); recortarla a 16:9 escondía media información y el nombre superpuesto chocaba con el
          texto del afiche. El nombre y la cancha ya están en <TorneoHeader>, justo abajo. */}
      {coverImageUrl && (
        <div
          style={{
            borderRadius: '16px',
            overflow: 'hidden',
            marginBottom: '16px',
            background: 'var(--surface-soft)',
          }}
        >
          <img
            data-testid="portada-torneo"
            src={coverImageUrl}
            alt={`Portada de ${tournamentName}`}
            loading="eager"
            style={{
              width: '100%',
              height: 'auto',
              maxHeight: '70vh',
              objectFit: 'contain',
              display: 'block',
              margin: '0 auto',
            }}
          />
        </div>
      )}

      <TorneoHeader
        name={tournamentName}
        format={format}
        modo={modo}
        clasificacionBruta={clasificacionBruta}
        torneo={torneo}
        courseName={courseName}
        holeCount={totalHoyos}
        dateStr={dateDisplay}
        audience="player"
        vista="ficha"
        right={<TournamentShareButton slug={slug} tournamentName={tournamentName} estadoTexto={badgeDelTorneo(torneo, new Date(), 'player', 'ficha').label} />}
      />

      {codigo && (
        <div
          style={{
            marginTop: '12px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            // --bg-surface (no --surface-soft): sobre el gris, el código en --brand-on-bg daba 4.43:1.
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '6px 12px',
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-dm-sans, 'DM Sans', system-ui, sans-serif)",
              fontSize: '12px',
              color: 'var(--text-2)',
            }}
          >
            Únete con
          </span>
          <span style={{ fontFamily: 'var(--font-dm-mono, "DM Mono", monospace)', fontSize: '14px', color: 'var(--brand-on-bg)', fontWeight: 700, letterSpacing: '0.1em' }}>{codigo}</span>
        </div>
      )}
    </div>
  )
}
