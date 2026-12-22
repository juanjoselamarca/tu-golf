// src/components/torneo/TorneoHeader.tsx
//
// Cabecera de torneo CANÓNICA — fuente única de la identidad visual del torneo
// (nombre + cancha + hoyos + formato + estado) en todas las superficies:
// /torneo/[slug], /torneo/[slug]/en-vivo, organizador/scoring, ronda-libre.
//
// Un solo componente con dos estados (decisión PM 21-jul):
//  - EN VIVO (estado en_curso, tone 'live') → bloque navy "broadcast" (energía de transmisión,
//    el look PGA que la calle valoró), reusa `--brand-dark`.
//  - borrador / finalizado → editorial claro con filete dorado.
//
// NO reinventa conceptos: el label + tono del estado vienen de la fuente única
// `tournament-status.ts` (audiencia player/organizer, tokens theme-aware) y el
// nombre del formato de `src/golf/formats` (getFormat().name). Ver
// [[feedback_un_concepto_una_fuente]].

import type { ReactNode } from 'react'
import { getFormat, KNOWN_FORMAT_KEYS } from '@/golf/formats'
import { sufijoDeModalidad } from '@/golf/core/rules'
import { COPY_CLASIFICACION_BRUTA } from '@/lib/vista-publica-copy'
import { COPY_PUNTOS_PROPIOS } from '@/golf/formats/tabla-stableford'
import { badgeDelTorneo } from '@/golf/tournament-status'
import type { StatusAudience, VistaDelBadge } from '@/golf/tournament-status'
import type { TorneoConFechas } from '@/golf/tournament-live-status'

/** CSS keyframes para el punto pulsante del badge "En vivo". Inyectado inline
 *  para no depender de globals.css ni de Tailwind @keyframes. */
// El punto late solo si el sistema no pide menos movimiento (WCAG 2.3.3): quieto sigue diciendo «en vivo».
const LIVE_PULSE_KEYFRAMES = `
@keyframes statusLivePulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(0.85); }
}
@media (prefers-reduced-motion: no-preference) {
  .status-live-dot { animation: statusLivePulse 2s ease-in-out infinite; }
}
`


export interface TorneoHeaderProps {
  name: string
  format: string
  modo: 'gross' | 'neto'
  /** Status + fechas: el estado sale de `estadoDelTorneo` (cierre automático incluido). */
  torneo: TorneoConFechas
  courseName?: string | null
  holeCount?: number | null
  /** Ej. "20 jul". Fecha ya formateada por el caller. */
  dateStr?: string | null
  /** Línea auxiliar chica bajo la meta (ej. "recién actualizado" en en-vivo). */
  note?: string | null
  /** Vocabulario del estado: el jugador y el organizador no leen lo mismo. */
  audience?: StatusAudience
  /** 'ficha' en /torneo/[slug] y su en-vivo: un cerrado por fecha dice "Resultados provisorios". */
  vista?: VistaDelBadge
  /** Slot opcional a la derecha (acciones). En vivo suele ir el chip solo. */
  right?: ReactNode
  /** Own row under the meta, for an action as wide as its text; told whether the header is the navy one. */
  footer?: (onDark: boolean) => ReactNode
  /**
   * Vista pública "solo bruto" (torneo neto, visor sin sesión): en vez de
   * "<Formato> Neto" dice "<Formato> · Clasificación bruta". El formato es el REAL
   * del torneo; lo que cambia es la clasificación que se muestra.
   */
  clasificacionBruta?: boolean
  /** Stableford con tabla propia (`juegaConPuntosPropios`): la modalidad suma «· puntos propios». */
  puntosPropios?: boolean
}

function metaLine(p: TorneoHeaderProps): string {
  // Guardar el lookup: getFormat() dispara captureError sobre keys desconocidas y
  // este componente re-renderiza en cada tick de lastUpdate. Solo resolvemos vía la
  // fuente canónica si la key es válida; si no, mostramos el valor crudo sin ruido.
  const formatName = KNOWN_FORMAT_KEYS.includes(p.format) ? getFormat(p.format).name : p.format
  return [
    p.courseName || null,
    p.holeCount ? `${p.holeCount} hoyos` : null,
    ...(p.clasificacionBruta
      ? [formatName, COPY_CLASIFICACION_BRUTA]
      : [[formatName, sufijoDeModalidad(p.format, p.modo)].filter(Boolean).join(' ')]),
    p.puntosPropios ? COPY_PUNTOS_PROPIOS : null,
    p.dateStr || null,
  ].filter(Boolean).join('  ·  ')
}

/** Chip de estado canónico (cabecera del torneo y portada del evento). `onDark` fuerza el verde brillante sobre el navy
 *  (los tokens `--status-*` están calibrados para superficies claras). En vivo va con punto y en mayúsculas
 *  («● EN VIVO», como la píldora de la ronda activa `LiveBadge` y el diseño v26 · 1); el texto del DOM no cambia. */
export function StatusChip({ label, bg, fg, tone, onDark }: { label: string; bg: string; fg: string; tone: string; onDark?: boolean }) {
  const liveDark = onDark && tone === 'live'
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap',
        padding: '5px 11px', borderRadius: '999px',
        fontSize: '13px', fontWeight: 700,
        fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
        // «● EN VIVO» en mayúsculas es el diseño aprobado (v26 · 1); a 13 px con el tracking máximo de §4.
        letterSpacing: tone === 'live' ? '0.04em' : undefined,
        textTransform: tone === 'live' ? 'uppercase' : undefined,
        background: liveDark ? 'rgba(74,222,128,0.14)' : bg,
        color: liveDark ? '#4ade80' : fg,
      }}
    >
      {tone === 'live' && (
        <>
          <style>{LIVE_PULSE_KEYFRAMES}</style>
          <span className="status-live-dot" style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'currentColor' }} />
        </>
      )}
      {label}
    </span>
  )
}

export function TorneoHeader(props: TorneoHeaderProps) {
  const { name, torneo, audience = 'player', vista = 'lista', note, right, footer } = props
  // Una sola regla para el chip y para navy vs claro: un torneo in_progress pero
  // pasado de fecha no puede verse "en vivo" en un lado y cerrado en otro.
  const badge = badgeDelTorneo(torneo, new Date(), audience, vista)
  const tone = badge.tone
  const isNavy = tone === 'live'
  const meta = metaLine(props)

  const serif = "var(--font-playfair, Georgia, serif)"
  const sans = "var(--font-dm-sans, 'DM Sans', sans-serif)"

  if (isNavy) {
    // ── V2 · Broadcast navy ──
    return (
      <section
        style={{
          position: 'relative', overflow: 'hidden',
          padding: '22px 20px 20px', borderRadius: '16px',
          background: 'var(--brand-dark)', color: '#ffffff', fontFamily: sans,
        }}
      >
        <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '4px', background: 'var(--brand-gold)' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '13px', color: 'var(--brand-gold)', fontWeight: 600, marginBottom: '8px' }}>
              Torneo en vivo
            </div>
            <h1 style={{ margin: 0, fontFamily: serif, fontSize: '25px', lineHeight: 1.14, fontWeight: 700, letterSpacing: '-0.01em', color: '#ffffff' }}>
              {name}
            </h1>
          </div>
          {right ?? <StatusChip label={badge.label} bg={badge.bg} fg={badge.fg} tone={tone} onDark />}
        </div>
        {meta && <div style={{ marginTop: '12px', fontSize: '13px', color: 'rgba(255,255,255,0.66)' }}>{meta}</div>}
        {note && <div style={{ marginTop: '6px', fontSize: '13px', color: 'rgba(255,255,255,0.56)' }}>{note}</div>}
        {footer && <div className="flex empty:hidden" style={{ marginTop: '14px' }}>{footer(true)}</div>}
      </section>
    )
  }

  // ── V1 · Editorial claro ──
  return (
    <section
      style={{
        padding: '22px 20px 20px', borderRadius: '16px',
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-card)',
        fontFamily: sans,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
        <h1 style={{ margin: 0, fontFamily: serif, fontSize: '25px', lineHeight: 1.14, fontWeight: 700, letterSpacing: '-0.01em', color: 'var(--text)' }}>
          {name}
        </h1>
        {right ?? <StatusChip label={badge.label} bg={badge.bg} fg={badge.fg} tone={tone} />}
      </div>
      <div style={{ height: '2px', width: '40px', background: 'var(--brand-gold)', borderRadius: '2px', margin: '14px 0 0' }} />
      {meta && <div style={{ marginTop: '12px', fontSize: '14px', color: 'var(--text-2)' }}>{meta}</div>}
      {note && <div style={{ marginTop: '6px', fontSize: '13px', color: 'var(--text-3)' }}>{note}</div>}
      {footer && <div className="flex empty:hidden" style={{ marginTop: '14px' }}>{footer(false)}</div>}
    </section>
  )
}

export default TorneoHeader
