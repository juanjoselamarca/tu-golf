/* eslint-disable @next/next/no-img-element */
// src/app/torneo/[slug]/components/TournamentHeader.tsx
//
// Header del torneo publico: foto de portada (opcional, entera y sin texto encima) +
// <TorneoHeader> (fuente unica de la identidad visual del torneo, compartida con
// /en-vivo y scoring) + codigo de inscripcion.

import { TorneoHeader } from '@/components/torneo/TorneoHeader'
import { badgeDelTorneo } from '@/golf/tournament-status'
import { estadoDelTorneo } from '@/golf/tournament-live-status'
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
      {/* Portada sin texto encima: suele ser el afiche del torneo (horarios, logos) y el nombre
          superpuesto chocaba con él; el nombre y la cancha ya están en <TorneoHeader>, justo abajo.
          Antes del torneo el afiche es lo útil y se ve entero; en curso o terminado lo útil es el
          leaderboard, así que el afiche se achica y queda a un toque para verlo completo. */}
      {coverImageUrl && (
        <PortadaDelTorneo
          url={coverImageUrl}
          tournamentName={tournamentName}
          compacta={PORTADA_COMPACTA.has(estadoDelTorneo(torneo, new Date()))}
        />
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

/** Estados en que el afiche cede la primera pantalla al leaderboard. */
const PORTADA_COMPACTA: ReadonlySet<string> = new Set(['en_curso', 'finalizado', 'vencido'])
/** Alto del afiche: entero antes del torneo; compacto (y tocable para verlo entero) después. */
const ALTO_PORTADA = { entera: '70vh', compacta: '160px' } as const

function PortadaDelTorneo({ url, tournamentName, compacta }: { url: string; tournamentName: string; compacta: boolean }) {
  // Compacta: alto fijo, sin salto de layout cuando la imagen carga en pleno torneo.
  // Entera: alto natural del afiche (vertical u horizontal) con tope, sin franjas vacías.
  const alto = compacta
    ? { height: ALTO_PORTADA.compacta }
    : { height: 'auto', maxHeight: ALTO_PORTADA.entera }
  const img = (
    <img
      data-testid="portada-torneo"
      src={url}
      alt={`Portada de ${tournamentName}`}
      loading="eager"
      style={{ width: '100%', ...alto, objectFit: 'contain', display: 'block' }}
    />
  )
  const marco = { display: 'block', position: 'relative', borderRadius: '16px', overflow: 'hidden', marginBottom: '16px', background: 'var(--surface-soft)' } as const
  // La URL la escribe el organizador (texto libre): solo se vuelve link si es http(s).
  if (!compacta || !/^https?:\/\//i.test(url)) return <div style={marco}>{img}</div>
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" style={marco}>
      {img}
      {/* Rótulo visible: sin él no se nota que la miniatura se amplía. Fondo opaco = contraste fijo sobre cualquier afiche. */}
      <span
        style={{
          position: 'absolute', right: '8px', bottom: '8px', padding: '4px 10px', borderRadius: '999px',
          background: 'var(--bg-surface)', color: 'var(--text)', fontSize: '13px', fontWeight: 600,
          fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)", boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
        }}
      >
        Ver afiche completo
      </span>
    </a>
  )
}
