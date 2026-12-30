'use client'

import Link from 'next/link'
import type { ImportRoundData } from '@/lib/import-types'
import type { ResultadoConfirmacion } from '@/hooks/useConfirmarImportacion'
import { useRevisionImportacion, type FormatoImportacion, type ModoImportacion } from '@/hooks/useRevisionImportacion'
import TarjetaRevision from './TarjetaRevision'
import { ArrowLeft } from '@/components/icons'
import { Button } from '@/components/ui/Button'
import { FONT_SIZE } from '@/lib/font-size'

interface StepReviewProps {
  rounds: ImportRoundData[]
  jobId: string | null
  /** Aviso que el jugador debe ver sobre la lista (p. ej. fotos que no se pudieron leer). */
  aviso?: string | null
  onBack: () => void
  onConfirm: (resultado: ResultadoConfirmacion, aceptadas: ImportRoundData[]) => void
}

export default function StepReview({ rounds: rondasIniciales, jobId, aviso, onBack, onConfirm }: StepReviewProps) {
  const {
    rounds, decisions, expandedCards, resumen, formato, setFormato, modoEfectivo, modoForzado, setModo,
    confirmando, confirmError, todasDuplicadas, toggleExpand, decidir, corregirGolpe, confirmarAceptadas,
  } = useRevisionImportacion({ rondasIniciales, jobId, onConfirm })

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      background: 'var(--bg)',
      display: 'flex', flexDirection: 'column',
      fontFamily: "'DM Sans', sans-serif",
    }}>
      <style>{`
        @keyframes reviewCardEnter {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* ── Header ── */}
      <div style={{
        padding: '12px 16px',
        paddingTop: 'calc(12px + env(safe-area-inset-top))',
        borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
          <button onClick={onBack} aria-label="Volver" style={{
            width: '44px', height: '44px', borderRadius: '50%',
            background: 'var(--surface-soft)', border: 'none',
            color: 'var(--text)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}><ArrowLeft size={18} strokeWidth={1.75} aria-hidden /></button>
          <div style={{ flex: 1 }}>
            <h2 style={{
              fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)',
              margin: 0, lineHeight: 1.2,
            }}>
              {`Revisar ${rounds.length} ${rounds.length === 1 ? 'ronda' : 'rondas'}`}
            </h2>
          </div>
        </div>

        {/* Summary pills */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {resumen.garmin > 0 && (
            <span style={{
              padding: '4px 12px', borderRadius: '8px', fontSize: FONT_SIZE.caption, fontWeight: 500,
              background: 'transparent', border: '1px solid var(--border-md)', color: 'var(--status-live-fg)',
            }}>
              {resumen.garmin} Garmin
            </span>
          )}
          {resumen.listas > 0 && (
            <span style={{
              padding: '4px 12px', borderRadius: '8px', fontSize: FONT_SIZE.caption, fontWeight: 500,
              background: 'transparent', border: '1px solid var(--border-md)', color: 'var(--status-live-fg)',
            }}>
              {resumen.listas} {resumen.listas === 1 ? 'lista' : 'listas'}
            </span>
          )}
          {resumen.porRevisar > 0 && (
            <span style={{
              padding: '4px 12px', borderRadius: '8px', fontSize: FONT_SIZE.caption, fontWeight: 500,
              background: 'transparent', border: '1px solid var(--border-md)', color: 'var(--status-open-fg)',
            }}>
              {resumen.porRevisar} revisar
            </span>
          )}
          {resumen.incompletas > 0 && (
            <span style={{
              padding: '4px 12px', borderRadius: '8px', fontSize: FONT_SIZE.caption, fontWeight: 500,
              background: 'transparent', border: '1px solid var(--border-md)', color: 'var(--status-closed-fg)',
            }}>
              {resumen.incompletas} {resumen.incompletas === 1 ? 'incompleta' : 'incompletas'}
            </span>
          )}
          {resumen.descartadas > 0 && (
            <span style={{
              padding: '4px 12px', borderRadius: '8px', fontSize: FONT_SIZE.caption, fontWeight: 500,
              background: 'transparent', color: 'var(--text-2)',
              border: '1px solid var(--border-md)',
            }}>
              {resumen.descartadas} {resumen.descartadas === 1 ? 'descartada' : 'descartadas'}
            </span>
          )}
        </div>
      </div>

      {/* ── Card list (scrollable) ── */}
      <div style={{
        flex: 1, overflowY: 'auto', padding: '16px',
        WebkitOverflowScrolling: 'touch',
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '16px' }}>
          {aviso && (
            <p
              role="alert"
              style={{
                margin: 0, padding: '10px 12px', borderRadius: '12px',
                background: 'var(--error-bg)', border: '1px solid var(--error-border)',
                color: 'var(--error-fg)', fontSize: FONT_SIZE.small, lineHeight: 1.45,
              }}
            >
              {aviso}
            </p>
          )}
          {rounds.map((round, idx) => (
            <TarjetaRevision
              key={round.tempId}
              round={round}
              idx={idx}
              status={decisions[round.tempId]}
              expandida={expandedCards[round.tempId] ?? false}
              onToggle={() => toggleExpand(round.tempId)}
              onDecidir={status => decidir(round.tempId, status)}
              onCorregirGolpe={(hoyo, golpes) => corregirGolpe(round.tempId, hoyo, golpes)}
            />
          ))}
        </div>
      </div>

      {/* ── Sticky bottom bar ── */}
      {resumen.aceptadas > 0 && (
        <div style={{
          position: 'sticky', bottom: 0, left: 0, right: 0,
          padding: '16px',
          paddingBottom: 'calc(16px + env(safe-area-inset-bottom))',
          background: 'var(--bg)', borderTop: '1px solid var(--border)',
        }}>
          {/* Format + mode selectors — se aplican a todas las rondas aceptadas */}
          <div style={{
            display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px',
            marginBottom: '12px',
          }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>Formato</span>
              <select
                value={formato}
                onChange={e => setFormato(e.target.value as FormatoImportacion)}
                style={{
                  background: 'var(--bg-surface)', border: '1px solid var(--text-3)',
                  color: 'var(--text)', fontSize: FONT_SIZE.body, padding: '8px 10px', minHeight: '44px',
                  borderRadius: '12px', outline: 'none', cursor: 'pointer',
                }}
              >
                <option value="stroke_play">Stroke Play</option>
                <option value="stableford">Stableford</option>
                <option value="match_play">Match Play</option>
                <option value="best_ball">Best Ball</option>
                <option value="scramble">Scramble</option>
                <option value="foursome">Foursome</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>Modo</span>
              <select
                value={modoEfectivo}
                onChange={e => setModo(e.target.value as ModoImportacion)}
                disabled={modoForzado}
                title={modoForzado ? 'Stableford y Match Play usan neto por regla R&A/USGA' : undefined}
                style={{
                  background: modoForzado ? 'var(--surface-soft)' : 'var(--bg-surface)', minHeight: '44px',
                  border: '1px solid var(--text-3)',
                  color: modoForzado ? 'var(--text-2)' : 'var(--text)', fontSize: FONT_SIZE.body, padding: '8px 10px',
                  borderRadius: '12px', outline: 'none', cursor: modoForzado ? 'not-allowed' : 'pointer',
                }}
              >
                <option value="gross">Gross</option>
                <option value="neto">Neto</option>
              </select>
            </label>
          </div>
          {confirmError && (
            <p
              role="alert"
              style={{
                margin: '0 0 12px', padding: '10px 12px', borderRadius: '12px',
                background: 'var(--error-bg)', border: '1px solid var(--error-border)',
                color: 'var(--error-fg)', fontSize: FONT_SIZE.caption, lineHeight: 1.45, textAlign: 'center',
              }}
            >
              {confirmError}
              {todasDuplicadas && (
                <>
                  <br />
                  <Link
                    href="/perfil/historial"
                    style={{
                      color: 'inherit', fontWeight: 700, textDecoration: 'underline',
                      display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 8px',
                    }}
                  >
                    Ver mi historial
                  </Link>
                </>
              )}
            </p>
          )}
          <Button size="lg" fullWidth loading={confirmando} onClick={() => void confirmarAceptadas()}>
            {confirmando ? 'Importando...' : `Importar ${resumen.aceptadas} ${resumen.aceptadas === 1 ? 'ronda' : 'rondas'}`}
          </Button>
        </div>
      )}
    </div>
  )
}
