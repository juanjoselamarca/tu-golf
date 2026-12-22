// Countdown del polling de las vistas en vivo ("Actualiza en Ns" + barra).
// Compartido entre ronda libre y torneo en-vivo. Sin Supabase Realtime desde el
// incidente del torneo Los Leones (04-oct-2026): la actualización es siempre por polling.
import type { ReactNode } from 'react'

export function RefreshStatus({ countdown, maxCountdown = 15, onRefresh, aviso, alPie = false }: {
  countdown: number; maxCountdown?: number; onRefresh?: () => void
  /** Reemplaza "Actualiza en Ns" cuando el polling no puede seguir (ej. sesión vencida). */
  aviso?: ReactNode
  /** Una línea discreta bajo la tabla, sin barra: arriba le quitaba el primer lugar al marcador (revisión LB Open, 10-dic). */
  alPie?: boolean
}) {
  if (alPie && !aviso) {
    return (
      <div data-testid="refresco-al-pie" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', marginTop: '16px', fontSize: '13px', color: 'var(--text-3)' }}>
        <span>Se actualiza solo · <span style={{ whiteSpace: 'nowrap' }}>en {countdown} s</span></span>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--brand-on-bg)', fontSize: '13px', fontWeight: 600, minHeight: '44px', padding: '0 8px', whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            Actualizar ahora
          </button>
        )}
      </div>
    )
  }
  return (
    <div style={{ marginBottom: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
        <span style={{
          color: 'var(--text-3)',
          fontSize: '13px', fontWeight: 600,
          display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          {aviso ?? `Actualiza en ${countdown}s`}
        </span>
        {onRefresh ? (
          <button
            onClick={onRefresh}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--brand-on-bg)', fontSize: '13px', fontWeight: 600,
              minHeight: '44px', margin: '-12px 0', padding: '0 8px', borderRadius: '4px',
              whiteSpace: 'nowrap', flexShrink: 0,
              transition: 'background 0.15s',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2, rgba(0,0,0,0.05))')}
            onMouseLeave={e => (e.currentTarget.style.background = 'none')}
          >
            ↻ Actualizar
          </button>
        ) : (
          <span style={{ color: 'var(--brand-on-bg)', fontSize: '13px' }}>
            Auto-refresh
          </span>
        )}
      </div>
      <div style={{
        width: '100%', height: '4px',
        background: 'var(--border)',
        borderRadius: '2px', overflow: 'hidden',
      }}>
        <div style={{
          width: `${(countdown / maxCountdown) * 100}%`,
          height: '100%',
          background: countdown <= 3 ? 'var(--status-live-fg)' : 'var(--brand)',
          borderRadius: '2px',
          transition: 'width 1s linear, background 0.3s',
        }} />
      </div>
    </div>
  )
}
