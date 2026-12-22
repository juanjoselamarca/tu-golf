// src/app/torneo/[slug]/components/TournamentHeader.tsx
//
// Header del torneo publico: foto de portada (opcional, `PortadaDelTorneo`) +
// <TorneoHeader> (fuente unica de la identidad visual del torneo, compartida con
// /en-vivo y scoring) + codigo de inscripcion.

import { TorneoHeader } from '@/components/torneo/TorneoHeader'
import { badgeDelTorneo } from '@/golf/tournament-status'
import type { TorneoConFechas } from '@/golf/tournament-live-status'
import { TournamentShareButton } from './TournamentShareButton'
import { PortadaDelTorneo } from '@/components/torneo/PortadaDelTorneo'
import { esPortadaMostrable } from '@/lib/eventos/galeria-de-portada'

export interface TournamentHeaderProps {
  tournamentName: string
  courseName: string | null
  totalHoyos: number
  /** Clave de formato (formato_juego); el label lo resuelve TorneoHeader. */
  format: string
  modo: 'gross' | 'neto'
  /** Vista pública "solo bruto": ver `TorneoHeader.clasificacionBruta`. */
  clasificacionBruta?: boolean
  /** Stableford con tabla propia: ver `TorneoHeader.puntosPropios`. */
  puntosPropios?: boolean
  /** Status + fechas: el estado que se muestra sale de `estadoDelTorneo`. */
  torneo: TorneoConFechas
  dateDisplay: string
  coverImageUrl: string | null
  codigo: string | null
  slug: string
  /** Torneo de un evento (inscribe el comité, `inscribeElComite`): por jugar dice «Por jugar», no «Inscripciones abiertas». */
  inscribeElComite?: boolean
}

export function TournamentHeader(props: TournamentHeaderProps) {
  const { tournamentName, courseName, totalHoyos, format, modo, clasificacionBruta, puntosPropios, torneo, dateDisplay, coverImageUrl, codigo, slug } = props

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '16px 16px 0' }}>
      {/* Portada: foto 16:9 con el nombre encima; al tocarla se ve entera (`PortadaDelTorneo`, fuente única
          compartida con la vista previa del organizador). */}
      {esPortadaMostrable(coverImageUrl) && <PortadaDelTorneo url={coverImageUrl} nombre={tournamentName} cancha={courseName} />}

      <TorneoHeader
        name={tournamentName}
        format={format}
        modo={modo}
        clasificacionBruta={clasificacionBruta}
        puntosPropios={puntosPropios}
        torneo={torneo}
        courseName={courseName}
        holeCount={totalHoyos}
        dateStr={dateDisplay}
        audience="player"
        vista="ficha"
        right={<TournamentShareButton slug={slug} tournamentName={tournamentName} estadoTexto={badgeDelTorneo(torneo, new Date(), 'player', 'ficha', { inscribeElComite: props.inscribeElComite }).label} />}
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
              fontSize: '13px',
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
