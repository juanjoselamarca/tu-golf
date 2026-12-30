// Dibujos de apoyo de las guías de importación. Van `aria-hidden`: el paso lo explica su texto.
// Siguen el tema de la app: solo tokens.

function DownloadArrowIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}

/* ───────────────────────────────────────────────────────────
   CSS Illustrations — Garmin ZIP mini illustrations
   ─────────────────────────────────────────────────────────── */

export function BrowserBar() {
  return (
    <div aria-hidden style={{
      width: 140, margin: '12px auto 0',
      borderRadius: 8,
      background: 'var(--surface-soft)',
      border: '1px solid var(--border-md)',
      overflow: 'hidden',
    }}>
      {/* Browser chrome */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4,
        padding: '5px 8px',
        background: 'var(--surface-soft)',
        borderBottom: '1px solid var(--border-md)',
      }}>
        <div style={{ display: 'flex', gap: 3 }}>
          {[0, 1, 2].map(i => (
            <div key={i} style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--text-3)' }} />
          ))}
        </div>
        <div style={{
          flex: 1, height: 14, borderRadius: 4,
          background: 'var(--surface-soft)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 6, color: 'var(--text-2)',
        }}>
          garmin.com/account
        </div>
      </div>
      {/* Body */}
      <div style={{ padding: '8px 10px' }}>
        <div style={{ height: 4, width: '60%', borderRadius: 2, background: 'var(--surface-border-strong)', marginBottom: 6 }} />
        <div style={{ height: 3, width: '80%', borderRadius: 2, background: 'var(--surface-border-strong)', marginBottom: 4 }} />
        <div style={{ height: 3, width: '45%', borderRadius: 2, background: 'var(--surface-border-strong)' }} />
      </div>
    </div>
  )
}

export function SettingsMenu() {
  return (
    <div aria-hidden style={{
      width: 140, margin: '12px auto 0',
      borderRadius: 8,
      background: 'var(--surface-soft)',
      border: '1px solid var(--border-md)',
      overflow: 'hidden', padding: 8,
    }}>
      {['Perfil', 'Gestión de datos', 'Notificaciones'].map((item, i) => (
        <div key={item} style={{
          padding: '6px 8px',
          borderRadius: 5,
          marginBottom: i < 2 ? 3 : 0,
          background: i === 1 ? 'rgba(196,153,42,0.15)' : 'transparent',
          border: i === 1 ? '1px solid rgba(196,153,42,0.3)' : '1px solid transparent',
          fontSize: 8,
          color: i === 1 ? 'var(--brand-on-bg)' : 'var(--text-2)',
          fontWeight: i === 1 ? 700 : 400,
        }}>
          {item}
        </div>
      ))}
    </div>
  )
}

export function ExportButton() {
  return (
    <div aria-hidden style={{
      width: 140, margin: '12px auto 0',
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
    }}>
      <div style={{
        padding: '8px 16px',
        borderRadius: 8,
        background: 'var(--status-open-bg)',
        border: '1px solid rgba(196,153,42,0.3)',
        display: 'flex', alignItems: 'center', gap: 6,
        fontSize: 9, fontWeight: 600, color: 'var(--brand-on-bg)',
      }}>
        <DownloadArrowIcon size={12} />
        Export Data
      </div>
    </div>
  )
}

export function EnvelopeIllustration() {
  return (
    <div aria-hidden style={{
      width: 140, margin: '12px auto 0',
      display: 'flex', justifyContent: 'center',
    }}>
      <div>
        <svg width="44" height="36" viewBox="0 0 44 36" fill="none">
          <rect x="2" y="6" width="40" height="28" rx="4" stroke="rgba(196,153,42,0.6)" strokeWidth="2" fill="rgba(196,153,42,0.08)" />
          <path d="M2 10l20 12 20-12" stroke="rgba(196,153,42,0.5)" strokeWidth="2" fill="none" />
          {/* Notification dot */}
          <circle cx="36" cy="8" r="5" fill="var(--brand)" opacity="0.8" />
          <text x="36" y="11" textAnchor="middle" fill="var(--brand-dark)" fontSize="7" fontWeight="700">1</text>
        </svg>
      </div>
    </div>
  )
}
