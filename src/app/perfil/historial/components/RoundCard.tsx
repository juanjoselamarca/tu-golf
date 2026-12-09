/**
 * RoundCard — una tarjeta de ronda en el historial.
 *
 * Encapsula: score + course + date + tee dot + HoleBar + menú "..." +
 * expanded scorecard + inline edit + excluded badge + ConfirmDeleteSheet.
 *
 * Local state propio para menuOpen y confirmDeleteOpen (no se lifta al parent).
 *
 * Refactor 'el que toca, ordena' — extraído del page.tsx monolítico.
 */
'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatLabel } from '@/golf/core/rules'
import { cuentaParaIndice } from '@/golf/formats'
import { vsPar } from '@/golf/core/compare'
import { parPerHoleArray } from '@/golf/core/holes'
import Scorecard, { type ScorecardHole, type ScorecardProps } from '@/components/Scorecard'
import HoleBar from '@/components/HoleBar'
import { ChevronDown, MoreVertical } from '@/components/icons'
import { RoundMenu, ConfirmDeleteSheet } from './RoundMenu'
import { InlineEditScores } from './InlineEditScores'
import { swatchDeTee } from '@/golf/courses/tee-colors'
import { computeStats, formatDateShort, formatOv, llevaChipNeto, scoreColor } from '../lib/helpers'
import type { HistoricalRound } from '../lib/types'

interface Props {
  round:           HistoricalRound
  isExpanded:      boolean
  isEditing:       boolean
  isLast:          boolean
  deleting:        boolean
  savingEdit:      boolean
  courseParCache?: Record<number, number>
  onToggleExpand:  () => void
  onStartEdit:     () => void
  onCancelEdit:    () => void
  onSaveEdit:      (scores: (number | null)[]) => Promise<void>
  onToggleExcluded: () => void
  onDeleteRound:   () => void
}

export function RoundCard({
  round: r,
  isExpanded: isOpen,
  isEditing,
  isLast,
  deleting,
  savingEdit,
  courseParCache: cp,
  onToggleExpand,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onToggleExcluded,
  onDeleteRound,
}: Props) {
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const kebabRef = useRef<HTMLButtonElement>(null)

  // Pares reales de la ronda (validados, sin rellenar hoyos que falten con par 4).
  const holePars = parPerHoleArray(r.par_per_hole)
  const dateStr  = formatDateShort(r.played_at)
  const holes    = r.holes_played ?? r.scores?.filter(Boolean).length ?? 18

  // Match Play no se mide por strokes vs par
  const isMatchPlay = r.formato_juego === 'match_play'
  // vsPar solo es válido sobre rondas COMPLETAS
  const playedScores = r.scores?.filter((s: number | null) => s != null).length ?? 0
  const isComplete   = playedScores >= holes && playedScores > 0
  // La fuente del gross es total_gross. Con pares: menos el par de los hoyos jugados. Si no hay
  // pares, o no cubren todos los hoyos jugados (huecos, pares de 9 en ronda de 18): el par
  // estándar del recorrido (36 / 72) vía `vsPar`, la fuente del motor. Nunca un par 4 inventado.
  const parJugado    = (holePars && isComplete) ? computeStats(r.scores, holePars)?.parJugado ?? null : null
  const ov           = (r.total_gross != null && !isMatchPlay && isComplete)
    ? (parJugado != null
        ? r.total_gross - parJugado
        : vsPar({ total_gross: r.total_gross, holes_played: holes }))
    : null
  // Color del tee: la tabla única del motor (`swatchDeTee`); gris si no es un color conocido.
  const teeSwatch    = r.tee_color ? swatchDeTee(r.tee_color) ?? { swatch: '#9ca3af' } : null

  return (
    <div
      id={`round-card-${r.id}`}
      className="card-animate"
      onClick={() => router.push(`/perfil/historial/${r.id}`)}
      style={{
        borderBottom: !isLast ? '1px solid var(--border)' : 'none',
        cursor: 'pointer',
      }}
    >
      {/* Row */}
      <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
        {/* Score — colored by vsPar */}
        <div style={{ flexShrink: 0, textAlign: 'center', width: '50px' }}>
          <div style={{
            fontFamily: 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace',
            fontSize: '26px', fontWeight: 700, lineHeight: 1,
            color: scoreColor(ov),
            fontVariantNumeric: 'tabular-nums',
          }}>
            {r.total_gross ?? '—'}
          </div>
          {ov != null && (
            <div style={{
              fontFamily: 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace',
              fontSize: '11px', fontWeight: 600, marginTop: '3px',
              color: scoreColor(ov),
            }}>
              {formatOv(ov)}
            </div>
          )}
        </div>

        {/* Divider */}
        <div style={{ width: '1px', height: '36px', background: 'var(--border)', flexShrink: 0 }} />

        {/* Info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)', flex: '1 1 auto', minWidth: 0, lineHeight: 1.25, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
              {r.course_name}
            </span>
            {r.formato_juego && r.formato_juego !== 'stroke_play' && (
              <span style={{
                display: 'inline-block',
                padding: '2px 8px',
                borderRadius: '6px',
                background: 'rgba(196,153,42,0.12)',
                color: 'var(--score-bogey-fg)',
                fontSize: '10px',
                fontWeight: 600,
                fontFamily: '"DM Mono", monospace',
                letterSpacing: '0.02em',
                marginLeft: '6px',
                flexShrink: 0,
              }}>
                {formatLabel(r.formato_juego, r.modo_juego)}
              </span>
            )}
            {llevaChipNeto(r.formato_juego, r.modo_juego) && (
              <span style={{
                display: 'inline-block',
                padding: '2px 6px',
                borderRadius: '6px',
                background: 'rgba(196,153,42,0.08)',
                color: 'var(--score-bogey-fg)',
                border: '1px solid rgba(196,153,42,0.25)',
                fontSize: '10px',
                fontWeight: 600,
                fontFamily: '"DM Mono", monospace',
                letterSpacing: '0.02em',
                marginLeft: '4px',
                flexShrink: 0,
              }}>
                NETO
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-3)' }}>{dateStr}</span>
            {teeSwatch && (
              <span style={{
                width: '8px', height: '8px', borderRadius: '50%',
                background: teeSwatch.swatch,
                border: teeSwatch.border ? `1px solid ${teeSwatch.border}` : 'none',
                display: 'inline-block', flexShrink: 0,
              }} />
            )}
            {r.match_result && (
              <span style={{ fontSize: '12px', color: 'var(--brand-on-bg)', fontWeight: 600 }}>
                {r.match_result}
              </span>
            )}
            {r.team_name && (
              <span style={{ fontSize: '12px', color: 'var(--text-2)' }}>
                Equipo: {r.team_name}
              </span>
            )}
          </div>
        </div>

        {/* Right side — menú "..." + chevron */}
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: '4px', position: 'relative' }}>
          <button
            ref={kebabRef}
            type="button"
            onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen) }}
            aria-label="Opciones de la tarjeta"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--text-3)', padding: '12px',
              minWidth: '44px', minHeight: '44px',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              borderRadius: '8px',
            }}
          >
            <MoreVertical size={16} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleExpand() }}
            aria-label={isOpen ? 'Colapsar scorecard' : 'Expandir scorecard'}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              padding: '6px', minWidth: '44px', minHeight: '44px',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text-3)',
              transition: 'transform 0.2s',
              transform: isOpen ? 'rotate(180deg)' : 'rotate(0)',
            }}
          >
            <ChevronDown size={14} strokeWidth={1.5} />
          </button>

          <RoundMenu
            open={menuOpen}
            anchorRef={kebabRef}
            isExcluded={!!r.excluded_from_handicap}
            deleting={deleting}
            onClose={() => setMenuOpen(false)}
            // Editar inline (expande la tarjeta + InlineEditScores), igual que el
            // botón "Editar" del scorecard expandido. Antes navegaba a
            // /perfil/historial/{id}?edit=1, pero ese detalle es SOLO-LECTURA e
            // ignora ?edit=1 → el botón "no hacía nada" (bug inbox 37348220).
            onEdit={onStartEdit}
            onToggleExcluded={onToggleExcluded}
            onRequestDelete={() => setConfirmDeleteOpen(true)}
          />
        </div>
      </div>

      {/* Garmin activity bar */}
      {r.scores && r.scores.some(Boolean) && (
        <div style={{ padding: '0 16px 8px' }}>
          <HoleBar
            scores={r.scores ?? []}
            pars={r.par_per_hole ?? (r.course_id && cp ? cp : undefined) ?? {}}
            totalHoles={r.holes_played ?? 18}
            height={5}
            gap={1.5}
          />
        </div>
      )}

      {/* Badge "Cuenta para índice" / "No cuenta" con razón */}
      {(() => {
        const { cuenta, razon } = cuentaParaIndice(r)
        return (
          <div style={{ padding: '0 16px 10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span
              title={razon}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '4px',
                fontSize: '11px', fontWeight: 600,
                padding: '3px 8px',
                borderRadius: '6px',
                background: cuenta ? 'var(--status-live-bg)' : 'var(--surface-soft)',
                color: cuenta ? 'var(--status-live-fg)' : 'var(--text-2)',
                fontFamily: '"DM Mono", monospace',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              <span aria-hidden>{cuenta ? '✓' : '∅'}</span>
              {cuenta ? 'cuenta para índice' : 'no cuenta'}
            </span>
            {!cuenta && (
              <span style={{ fontSize: '10px', color: 'var(--text-3)' }}>{razon}</span>
            )}
          </div>
        )
      })()}

      {/* Expanded scorecard */}
      {isOpen && (() => {
        const parPerHoleRaw = r.par_per_hole ?? {}
        const coursePars: Record<number, number> = cp ?? {}
        const getParFor = (n: number): number => {
          const fromRound = parPerHoleRaw[String(n)] ?? (parPerHoleRaw as Record<number, number>)[n]
          if (typeof fromRound === 'number') return fromRound
          return coursePars[n] ?? 4
        }
        const totalHoles = r.holes_played ?? 18
        const scorecardHoles: ScorecardHole[] = Array.from({ length: totalHoles }, (_, i) => ({
          numero: i + 1,
          par: getParFor(i + 1),
          stroke_index: i + 1,
        }))
        const scorecardScores: Record<string, number> = Object.fromEntries(
          (r.scores ?? [])
            .map((s: number | null, i: number) => [String(i + 1), s] as [string, number | null])
            .filter((pair): pair is [string, number] => pair[1] != null)
        )

        return (
          <div style={{ padding: '0 0 14px' }} onClick={(e) => e.stopPropagation()}>
            <Scorecard
              holes={scorecardHoles}
              scores={scorecardScores}
              courseHandicap={0}
              modo="gross"
              formato={(r.formato_juego as ScorecardProps['formato']) ?? 'stroke_play'}
              playerName={undefined}
              courseName={r.course_name}
              date={dateStr}
            />

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '10px', padding: '0 10px' }}>
              {!isEditing && (
                <button
                  onClick={(e) => { e.stopPropagation(); onStartEdit() }}
                  style={{
                    background: 'none', border: '1px solid var(--border)', borderRadius: '8px',
                    padding: '6px 14px', fontSize: '12px', color: 'var(--brand-on-bg)', fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Editar
                </button>
              )}
              <button
                onClick={(e) => { e.stopPropagation(); setConfirmDeleteOpen(true) }}
                disabled={deleting}
                style={{
                  background: 'none', border: '1px solid rgba(220,38,38,0.35)', borderRadius: '8px',
                  padding: '6px 14px', fontSize: '12px', color: 'var(--error-fg)', fontWeight: 500,
                  cursor: 'pointer', opacity: deleting ? 0.5 : 1,
                }}
              >
                {deleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>

            {/* Edit mode */}
            {isEditing && (
              <InlineEditScores
                initialScores={r.scores}
                hoyos={r.metadata?.hoyos}
                estimados={r.metadata?.estimados}
                saving={savingEdit}
                onSave={(scores) => void onSaveEdit(scores)}
                onCancel={onCancelEdit}
              />
            )}
          </div>
        )
      })()}

      {/* ConfirmDeleteSheet — modal inline, reemplaza window.confirm */}
      <ConfirmDeleteSheet
        open={confirmDeleteOpen}
        courseLabel={r.course_name || 'esa cancha'}
        dateLabel={r.played_at ? formatDateShort(r.played_at) : 'esta ronda'}
        deleting={deleting}
        onConfirm={() => {
          onDeleteRound()
          setConfirmDeleteOpen(false)
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  )
}
