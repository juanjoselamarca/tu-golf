'use client'
import type { Profile } from '@/lib/data/perfil'
import { formatRelativeTime } from '@/lib/format'
import { formatearIndice } from '@/golf/handicap-index-range'
import { MIN_DIFERENCIALES_INDICE } from '@/golf/core/whs-index'
import { FONT_SIZE } from '@/lib/font-size'
import Link from 'next/link'
import { LinkIcon, Check, RefreshCw } from '@/components/icons'

const etiquetaStyle: React.CSSProperties = { fontSize: FONT_SIZE.small, fontWeight: 600, color: 'var(--text-2)', margin: '0 0 8px' }
const numeroStyle: React.CSSProperties = { fontSize: FONT_SIZE.stat, fontWeight: 600, color: 'var(--text)', lineHeight: 1, margin: '0 0 8px' }
const detalleStyle: React.CSSProperties = { fontSize: FONT_SIZE.caption, color: 'var(--text-2)', margin: 0, lineHeight: 1.4 }

interface Props {
  profile: Profile
  fedegolf: { refreshing: boolean; msg: { kind: 'ok' | 'warn' | 'error'; text: string } | null; refresh: () => void }
  vinculado: boolean
  /** FedeGolf rechazó la clave guardada: el CTA pasa a "Reconectar". */
  requiereReconexion: boolean
  /** FedeGolf no tiene índice vigente para el RUT: el valor es el último conocido, no el oficial. */
  sinIndiceVigente: boolean
  onOpenVincular: () => void
  onOpenBreakdown: () => void
  /** Abre el modal "Tu índice oficial, explicado" (tarjetas FedeGolf). */
  onOpenOficial: () => void
}

export function DualIndexCards({ profile, fedegolf, vinculado, requiereReconexion, sinIndiceVigente, onOpenVincular, onOpenBreakdown, onOpenOficial }: Props) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px', animation: 'profileIn 480ms cubic-bezier(0.16,1,0.3,1) both', animationDelay: '100ms' }}>
      {/* Índice Federación */}
      <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px 12px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <p style={etiquetaStyle}>
          Federación
        </p>
        <p className="num" style={numeroStyle}>
          {profile.indice != null ? formatearIndice(profile.indice) : '—'}
        </p>
        <p style={detalleStyle}>
          {vinculado && sinIndiceVigente
            ? (profile.indice != null ? 'FedeGolf sin índice vigente · es tu último índice' : 'FedeGolf sin índice vigente')
            : 'Oficial USGA · torneos federados'}
        </p>
        {vinculado ? (
          <>
            {/* CTA educativo — abre el desglose de las tarjetas oficiales que
                componen el índice (simétrico al "Ver qué rondas cuentan →" de
                Golfers+). Solo si hay índice oficial que explicar. */}
            {profile.indice != null && (
              <button
                type="button"
                onClick={onOpenOficial}
                aria-label="Ver cómo se calcula tu índice oficial"
                style={{
                  marginTop: '4px', background: 'transparent', border: 'none', padding: 0, minHeight: '44px',
                  fontSize: FONT_SIZE.caption, color: 'var(--brand-on-bg)', cursor: 'pointer', fontWeight: 600,
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px',
                }}
              >
                Ver cómo se calcula →
              </button>
            )}
            {/* Botón "Actualizar" — inbox 25366393. Trigger manual al sync FedeGolf
                (cooldown 4h server-side). No se muestra mientras refresca para evitar
                doble-click. Mensaje de resultado debajo, auto-clear a los 6s. */}
            <button
              type="button"
              onClick={fedegolf.refresh}
              disabled={fedegolf.refreshing}
              aria-label="Actualizar índice FedeGolf"
              style={{
                marginTop: '4px',
                minHeight: '44px',
                padding: '10px 12px',
                background: 'transparent',
                border: '1px solid var(--border)',
                borderRadius: '12px',
                fontSize: FONT_SIZE.caption,
                fontWeight: 600,
                color: fedegolf.refreshing ? 'var(--text-3)' : 'var(--brand-on-bg)',
                cursor: fedegolf.refreshing ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
              }}
            >
              <RefreshCw size={16} strokeWidth={1.75} aria-hidden style={{ animation: fedegolf.refreshing ? 'fedegolfSpin 800ms linear infinite' : 'none' }} />
              {fedegolf.refreshing ? 'Actualizando…' : 'Actualizar'}
            </button>
            {fedegolf.msg && (
              <p
                role="status"
                aria-live="polite"
                style={{
                  marginTop: '8px',
                  marginBottom: 0,
                  fontSize: FONT_SIZE.caption,
                  lineHeight: 1.4,
                  color: fedegolf.msg.kind === 'error' ? 'var(--error-fg)' : fedegolf.msg.kind === 'warn' ? 'var(--text-2)' : 'var(--status-live-fg)',
                }}
              >
                {fedegolf.msg.text}
              </p>
            )}
            {/* Acceso a gestionar/desvincular la cuenta ya vinculada */}
            <button
              type="button"
              onClick={onOpenVincular}
              style={{
                marginTop: '4px', background: 'transparent', border: 'none', padding: 0, minHeight: '44px',
                fontSize: FONT_SIZE.caption, color: 'var(--text-2)', cursor: 'pointer',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px',
              }}
            >
              <Check size={16} strokeWidth={1.75} color="var(--status-live-fg)" />
              FedeGolf vinculada
            </button>
          </>
        ) : (
          /* Sin cuenta vinculada: punto de entrada al flujo de vinculación
             (inbox 2f76dcaf — antes "Actualizar" mostraba "Vincula tu cuenta
             FedeGolf primero" sin dónde hacerlo). Si la clave cambió, el mismo
             flujo reconecta (el upsert reemplaza la clave guardada). */
          <>
          {requiereReconexion && (
            <p role="status" style={{ ...detalleStyle, marginTop: '8px' }}>
              Cambiaste tu clave en FedeGolf
            </p>
          )}
          <button
            type="button"
            onClick={onOpenVincular}
            aria-label={requiereReconexion ? 'Reconectar cuenta FedeGolf' : 'Vincular cuenta FedeGolf'}
            style={{
              marginTop: '12px',
              minHeight: '44px',
              padding: '8px',
              background: 'transparent',
              border: '1px solid rgba(196,153,42,0.35)',
              borderRadius: '12px',
              fontSize: FONT_SIZE.caption,
              fontWeight: 600,
              color: 'var(--brand-on-bg)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <LinkIcon size={16} strokeWidth={1.75} aria-hidden style={{ flexShrink: 0 }} />
            {requiereReconexion ? 'Reconectar FedeGolf' : 'Vincular FedeGolf'}
          </button>
          </>
        )}
        <style jsx>{`
          @keyframes fedegolfSpin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>

      {/* Índice Golfers+ — clickeable cuando hay índice para abrir el desglose
          de qué rondas cuentan (inbox 82af3d48). */}
      {profile.indice_golfers != null ? (
        <button
          type="button"
          onClick={onOpenBreakdown}
          aria-label="Ver qué rondas cuentan para el cálculo"
          style={{
            background: 'var(--bg)',
            border: '1px solid rgba(196,153,42,0.35)',
            borderRadius: '16px',
            padding: '16px 12px',
            textAlign: 'center',
            cursor: 'pointer',
            width: '100%',
            fontFamily: 'inherit',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <p style={etiquetaStyle}>
            Golfers+
          </p>
          <p className="num" style={numeroStyle}>
            {formatearIndice(profile.indice_golfers)}
          </p>
          <p style={detalleStyle}>
            Rendimiento real · coaching y amistosos
          </p>
          {profile.indice_golfers_updated_at && (
            <p className="num" style={{ ...detalleStyle, marginTop: '4px' }}>
              Actualizado {formatRelativeTime(profile.indice_golfers_updated_at)}
            </p>
          )}
          <p style={{ ...detalleStyle, color: 'var(--brand-on-bg)', fontWeight: 600, marginTop: 'auto', paddingTop: '12px' }}>
            Ver qué rondas cuentan →
          </p>
        </button>
      ) : (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px', textAlign: 'center', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
          <p style={etiquetaStyle}>
            Golfers+
          </p>
          <p style={detalleStyle}>
            Juega {MIN_DIFERENCIALES_INDICE} rondas válidas (canchas con slope y rating) para activar tu índice
          </p>
          <Link href="/ronda-libre/nueva" style={{ fontSize: FONT_SIZE.caption, color: 'var(--brand-on-bg)', fontWeight: 600, textDecoration: 'none', minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}>
            Jugar ahora →
          </Link>
        </div>
      )}
    </div>
  )
}
