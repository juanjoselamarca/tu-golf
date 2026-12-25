'use client'

// src/app/organizador/nuevo/components/StartModal.tsx
//
// Pantalla de arranque del wizard: "¿Por dónde empezamos?"
// - Empezar desde cero
// - Empezar con plantilla
// - Continuar un borrador reciente
// - Duplicar desde un torneo previo
// - Evento de dos formatos (nombre del evento → primer torneo). Dentro de un evento, arriba va en qué paso va; en el
//   segundo torneo, lo primero que ofrece es empezar con la cancha, la fecha y los hoyos del primero.

import { useEffect, useState } from 'react'
import { FORMATS } from '@/golf/formats'
import { Button } from '@/components/ui/Button'
import { pageStyle } from '../styles'
import type { DraftSummary, TournamentSummary } from '../types'
import { TOURNAMENT_TEMPLATES, type TournamentTemplate } from '../tournament-templates'
import type { EventoNuevo } from '../evento-nuevo'
import { AvisoDelEvento, OpcionEventoDeDosFormatos } from './EventoNuevo'
import { FONT_SIZE } from '@/lib/font-size'

export interface StartModalProps {
  recentTournaments: TournamentSummary[]
  existingDrafts: DraftSummary[]
  onStartFromScratch: () => void
  onStartFromTemplate: (template: TournamentTemplate) => void
  onDuplicateFromTournament: (id: string) => void
  onResumeDraft: (id: string) => void
  creating: boolean
  errorMsg: string | null
  /** Dentro de un «Evento de dos formatos»: en qué paso va. */
  evento?: EventoNuevo | null
  /** Fuera de un evento: empezar uno con este nombre. */
  onEmpezarEvento?: (nombre: string, slugDelPrimero?: string) => void
  /** Navegando al evento recién empezado: nada más se puede tocar hasta que llegue. */
  entrandoAlEvento?: boolean
  /** Torneos suyos que pueden ser el torneo 1 de un evento nuevo. */
  libresParaEvento?: TournamentSummary[]
  /** Segundo torneo de un evento: empezar con la cancha, la fecha y los hoyos del primero. */
  onEmpezarJuntoAlPrimero?: () => void
  /** Dentro de un evento: dejarlo (torneo suelto o, en el segundo, volver al primero). */
  onSalirDelEvento?: () => void
}

export function StartModal({
  recentTournaments,
  existingDrafts,
  onStartFromScratch,
  onStartFromTemplate,
  onDuplicateFromTournament,
  onResumeDraft,
  creating: creandoBorrador,
  entrandoAlEvento = false,
  libresParaEvento = [],
  errorMsg,
  evento = null,
  onEmpezarEvento,
  onEmpezarJuntoAlPrimero,
  onSalirDelEvento,
}: StartModalProps) {
  // `mounted` evita hydration mismatch en `formatRelativeDate` que usa Date.now().
  // Durante SSR renderea formato absoluto (determinístico); tras hydrate cambia a relativo.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  // Todo bloqueado mientras se crea el borrador o se entra al evento; «Creando...» solo al crear.
  const creating = creandoBorrador || entrandoAlEvento
  // Qué botón de arriba se tocó: «Creando...» va en ese, no en el otro (en el segundo torneo hay dos).
  const [tocado, setTocado] = useState<'junto' | 'cero' | null>(null)
  const creandoJunto = creandoBorrador && tocado === 'junto'
  const creandoDesdeCero = creandoBorrador && (tocado === 'cero' || (tocado === null && evento?.paso !== 'segundo'))

  return (
    <div style={pageStyle}>
      <div style={containerStyle}>
        <h1 style={titleStyle}>Nuevo torneo</h1>
        <p style={subtitleStyle}>¿Por dónde empezamos?</p>

        {errorMsg && (
          <div style={errorStyle} role="alert">
            {errorMsg}
          </div>
        )}

        {evento && <AvisoDelEvento evento={evento} onSalir={onSalirDelEvento} />}

        {evento?.paso === 'segundo' && onEmpezarJuntoAlPrimero && (
          <Button
            type="button"
            variant="commit"
            fullWidth
            onClick={() => { setTocado('junto'); onEmpezarJuntoAlPrimero() }}
            disabled={creating}
            data-testid="nuevo-evento-copiar-primero"
          >
            {/* El nombre del primero ya está en el aviso de arriba: acá no se repite (un nombre largo no cabe). */}
            {creandoJunto ? 'Creando...' : 'Misma cancha y fecha que el primero'}
          </Button>
        )}

        <Button
          type="button"
          variant={evento?.paso === 'segundo' ? 'nav' : 'commit'}
          fullWidth
          onClick={() => { setTocado('cero'); onStartFromScratch() }}
          disabled={creating}
        >
          {creandoDesdeCero ? 'Creando...' : evento?.paso === 'segundo' ? 'Empezar en blanco' : '+ Empezar desde cero'}
        </Button>

        {!evento && onEmpezarEvento && <OpcionEventoDeDosFormatos onEmpezar={onEmpezarEvento} disabled={creating} entrando={entrandoAlEvento} torneosPropios={libresParaEvento} />}

        {/* Dentro de un evento, las plantillas (18 hoyos, otros formatos) y duplicar torneos viejos solo confunden: el
            organizador no supo cuál tocar y el segundo torneo partía vacío (simulación LB Open 09-dic). */}
        {!evento && (<>
        <section style={sectionStyle}>
          <h2 style={sectionTitleStyle}>Empezar con plantilla</h2>
          {/* focus-visible ring para navegación por teclado */}
          <style>{`.tmpl-card:focus-visible{outline:2px solid #c4992a;outline-offset:2px}`}</style>
          <div style={templateGridStyle}>
            {TOURNAMENT_TEMPLATES.map((t) => (
              <button
                type="button"
                key={t.format + t.holes}
                className="tmpl-card"
                style={templateCardStyle}
                onClick={() => { setTocado(null); onStartFromTemplate(t) }}
                disabled={creating}
              >
                <span style={templateNameStyle}>{t.name}</span>
                <span style={templateDescStyle}>{t.description}</span>
              </button>
            ))}
          </div>
        </section>

        </>)}

        {existingDrafts.length > 0 && (
          <section style={sectionStyle}>
            <h2 style={sectionTitleStyle}>Continuar un borrador</h2>
            <ul style={listStyle}>
              {existingDrafts.map((d) => (
                <li key={d.id} style={listItemStyle}>
                  <button
                    type="button"
                    style={listButtonStyle}
                    onClick={() => { setTocado(null); onResumeDraft(d.id) }}
                    disabled={creating}
                  >
                    <span style={{ fontWeight: 600 }}>{d.name?.trim() || 'Sin nombre'}</span>
                    <span style={listMetaStyle} suppressHydrationWarning>
                      {mounted ? formatRelativeDate(d.updated_at) : formatDate(d.updated_at)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!evento && recentTournaments.length > 0 && (
          <section style={sectionStyle}>
            <h2 style={sectionTitleStyle}>Duplicar desde un torneo previo</h2>
            <ul style={listStyle}>
              {recentTournaments.slice(0, 5).map((t) => (
                <li key={t.id} style={listItemStyle}>
                  <button
                    type="button"
                    style={listButtonStyle}
                    onClick={() => { setTocado(null); onDuplicateFromTournament(t.id) }}
                    disabled={creating}
                  >
                    <span style={{ fontWeight: 600 }}>{t.name}</span>
                    <span style={listMetaStyle}>
                      {FORMATS[t.format]?.name ?? t.format} · {formatDate(t.date_start)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

/**
 * Deterministic ES-cl date formatter — produces idéntico HTML en server y
 * client. NO usar `toLocaleDateString` acá: aunque Node tenga full-icu,
 * `'es-CL'` puede producir variantes sutiles entre runtimes y dispara
 * React error #425 (hydration mismatch) durante SSR.
 *
 * Usa `getUTC*` porque `date_start` y `updated_at` son ISO timestamps;
 * `getDate()` (local TZ) generaría días distintos entre server UTC y
 * cliente GMT-X. (Por eso no se usa `@/lib/format` acá, que trabaja en TZ local.)
 */
const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export function formatDate(iso?: string | null): string {
  if (!iso) return 'sin fecha'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getUTCDate()} ${MONTHS_ES[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/**
 * Relative date ("hace 5 min"). Usa `Date.now()` que difiere entre server
 * y client → hydration mismatch. **Solo llamar tras mount** (ver flag
 * `mounted` arriba). Durante SSR usar `formatDate` como fallback.
 */
export function formatRelativeDate(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = Date.now()
  const delta = now - d.getTime()
  const minutes = Math.floor(delta / 60000)
  if (minutes < 1) return 'hace un momento'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `hace ${days} d`
  return formatDate(iso)
}

// ── Styles ────────────────────────────────────────────────────────────

const containerStyle: React.CSSProperties = {
  maxWidth: 560,
  // En móvil la tarjeta no puede tocar los bordes de la pantalla.
  width: 'calc(100% - 32px)',
  boxSizing: 'border-box',
  margin: '32px auto',
  padding: 24,
  borderRadius: 16,
  background: 'var(--card-bg)',
  border: '1px solid var(--border)',
  display: 'flex',
  flexDirection: 'column',
  gap: 16,
}

// h1 de página = Playfair 28 / 600 (DESIGN.md §4).
const titleStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--font-playfair), "Playfair Display", serif',
  fontSize: FONT_SIZE.h1,
  fontWeight: 600,
  lineHeight: 1.15,
}

const subtitleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: FONT_SIZE.small,
  color: 'var(--text-secondary)',
}

const errorStyle: React.CSSProperties = {
  background: 'var(--error-bg)',
  color: 'var(--error-fg)',
  padding: '8px 12px',
  borderRadius: 8,
  fontSize: FONT_SIZE.caption,
  border: '1px solid var(--error-border)',
}

const sectionStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  paddingTop: 16,
  borderTop: '1px solid var(--border)',
}

const sectionTitleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: FONT_SIZE.caption,
  fontWeight: 700,
  color: 'var(--text-3)',
}

const listStyle: React.CSSProperties = {
  listStyle: 'none',
  padding: 0,
  margin: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
}

const listItemStyle: React.CSSProperties = {
  margin: 0,
}

const listButtonStyle: React.CSSProperties = {
  appearance: 'none',
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  width: '100%',
  padding: '10px 14px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--bg-surface)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.small,
  color: 'var(--text-primary)',
  cursor: 'pointer',
  textAlign: 'left',
  gap: 12,
}

const listMetaStyle: React.CSSProperties = {
  fontSize: FONT_SIZE.caption,
  color: 'var(--text-secondary)',
}

const templateGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
  gap: 8,
}

const templateCardStyle: React.CSSProperties = {
  appearance: 'none',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 4,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--bg-surface)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.small,
  color: 'var(--text-primary)',
  cursor: 'pointer',
  textAlign: 'left',
  transition: 'border-color 150ms ease, box-shadow 150ms ease',
}

const templateNameStyle: React.CSSProperties = {
  fontWeight: 600,
  fontSize: FONT_SIZE.small,
}

const templateDescStyle: React.CSSProperties = {
  fontSize: FONT_SIZE.caption,
  color: 'var(--text-secondary)',
  lineHeight: 1.3,
}
