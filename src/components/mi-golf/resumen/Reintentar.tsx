'use client'

// Un solo «Reintentar» para la pestaña: vuelve a pedir sus datos al servidor sin recargar la
// página (`router.refresh`). Ícono estándar + la acción, sin frase (regla de Juanjo 9-dic); cada
// bloque caído lo marca con su ícono y «No cargó» (`BloqueError`). La única región viva de la pestaña: dice
// «Cargando…» mientras se vuelve a pedir (los avisos de cada bloque no se anuncian).
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from '@/components/icons'

export function Reintentar() {
  const router = useRouter()
  const [cargando, startTransition] = useTransition()
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 16 }}>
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
      <span className="sr-only" aria-live="polite">{cargando ? 'Cargando…' : ''}</span>
    </div>
  )
}
