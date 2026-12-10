'use client'

/**
 * Tarjeta del feed `/en-vivo` para un torneo: su nombre, dónde se juega y cuántos grupos o matches hay en cancha, con
 * un solo destino, su marcador. Reemplaza las N tarjetas sueltas «Match Play» (una por match, sin nombre ni equipos)
 * que veía el espectador (revisión LB Open, 10-dic). El marcador se lee en el torneo, no aquí: el feed es público y
 * cacheado, y un resumen de la copa sin el neto sería un número a medias.
 */
import Link from 'next/link'
import { formatLabel } from '@/golf/core/rules'
import { rutaEnVivoDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { enCanchaDelTorneo, type TorneoEnElFeed } from '@/lib/ronda/feed-en-vivo'

export function TorneoEnVivoCard({ torneo, haceCuanto }: { torneo: TorneoEnElFeed; haceCuanto: string }) {
  return (
    <Link
      href={rutaEnVivoDelTorneo(torneo.slug)}
      data-testid="en-vivo-torneo"
      style={{ textDecoration: 'none', display: 'block' }}
    >
      <div style={{
        background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 16,
        display: 'flex', flexDirection: 'column', gap: 6,
      }}>
        <div style={{ fontSize: 13, color: 'var(--text-2)', fontFamily: 'var(--font-dm-sans)' }}>
          Torneo · {formatLabel(torneo.formato_juego)}
        </div>
        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', fontFamily: 'var(--font-dm-sans)', lineHeight: 1.25 }}>
          {torneo.nombre}
        </div>
        <div style={{ fontSize: 14, color: 'var(--text-2)', fontFamily: 'var(--font-dm-sans)' }}>
          {torneo.course_name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 6 }}>
          <span style={{ fontSize: 14, color: 'var(--text)', fontFamily: 'var(--font-dm-sans)' }}>
            {/* Cada tramo entero: a 390 px se cortaba «Por / comenzar». */}
            <span style={{ whiteSpace: 'nowrap' }}>{enCanchaDelTorneo(torneo)} <span style={{ color: 'var(--text-2)' }}>·</span></span>{' '}
            <span style={{ color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{torneo.empezado ? haceCuanto : 'Por comenzar'}</span>
          </span>
          <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--brand-on-bg)', fontFamily: 'var(--font-dm-sans)', whiteSpace: 'nowrap', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
            Ver marcador →
          </span>
        </div>
      </div>
    </Link>
  )
}
