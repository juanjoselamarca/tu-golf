import Link from 'next/link'
import { FONT_SIZE } from '@/lib/font-size'

/** Invitación a importar el historial (FedeGolf, Garmin, CSV). */
export function SyncHistorialBlock() {
  return (
    <div style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border)',
      borderRadius: '16px',
      padding: '16px 18px',
      marginBottom: '16px',
    }}>
      <div style={{
        fontSize: FONT_SIZE.caption, fontWeight: 500, color: 'var(--text-2)',
        marginBottom: '4px',
      }}>
        Sincronización
      </div>
      <div style={{
        fontSize: FONT_SIZE.h2, color: 'var(--text)', fontWeight: 600,
        marginBottom: '4px',
      }}>
        Trae tu historial completo
      </div>
      <p style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', margin: '0 0 14px', lineHeight: 1.5 }}>
        Importa tus rondas desde FedeGolf, Garmin Connect o un CSV — el Índice Golfers+ y CPI™ se recalculan automáticamente.
      </p>
      <Link
        href="/importar"
        style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          minHeight: '44px', padding: '0 18px',
          background: 'transparent', border: '1px solid rgba(196,153,42,0.6)',
          color: 'var(--brand-on-bg)', borderRadius: '12px',
          fontSize: FONT_SIZE.caption, fontWeight: 600, textDecoration: 'none',
        }}
      >
        Importar historial →
      </Link>
    </div>
  )
}
