'use client'

// Un solo «Reintentar» para la pestaña: vuelve a pedir sus datos al servidor sin recargar la
// página (`router.refresh`). Cada bloque caído solo dice qué no cargó.
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from '@/components/icons'
import { SECUNDARIO } from './piezas'

export function Reintentar({ texto }: { texto: string }) {
  const router = useRouter()
  const [cargando, startTransition] = useTransition()
  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 16 }}>
      <span style={SECUNDARIO}>{texto}</span>
      <button
        type="button"
        onClick={() => startTransition(() => router.refresh())}
        disabled={cargando}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 16px', flex: 'none',
          borderRadius: 12, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)',
          color: 'var(--text)', fontSize: 16, fontWeight: 600, fontFamily: 'inherit', cursor: cargando ? 'default' : 'pointer',
        }}
      >
        <RefreshCw aria-hidden size={18} strokeWidth={1.75} style={{ flex: 'none' }} />
        {cargando ? 'Cargando…' : 'Reintentar'}
      </button>
    </div>
  )
}
