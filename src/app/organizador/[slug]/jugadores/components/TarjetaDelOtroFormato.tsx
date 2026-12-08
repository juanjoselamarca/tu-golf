import Link from 'next/link'
import { etiquetaDeLosHoyos } from '@/golf/torneo/dos-formatos'
import type { VinculoDelPanel } from '@/lib/data/torneos-dos-formatos'

/**
 * «Después del Ryder» / «Antes del Padre-Hijo»: el otro torneo del evento, según el orden de la portada. Con este ya
 * cerrado y el otro a continuación, «Sigue: Padre-Hijo» (lo que el organizador tiene que hacer ahora).
 */
export function otroDelVinculo(v: VinculoDelPanel, torneoId: string, { cerrado = false }: { cerrado?: boolean } = {}) {
  const soyElPrimero = v.primero.id === torneoId
  const este = soyElPrimero ? v.primero : v.segundo
  const otro = soyElPrimero ? v.segundo : v.primero
  return {
    otro,
    titulo: cerrado && soyElPrimero ? `Sigue: ${otro.name}` : `${soyElPrimero ? 'Después de' : 'Antes de'} ${este.name}`,
    bajada: `${otro.name} · ${etiquetaDeLosHoyos(otro)}`,
  }
}

/** Tarjeta del otro torneo del evento dos formatos (diseño v26): lleva a su panel. */
export function TarjetaDelOtroFormato({ vinculo, torneoId, cerrado = false }: { vinculo: VinculoDelPanel; torneoId: string; cerrado?: boolean }) {
  const { otro, titulo, bajada } = otroDelVinculo(vinculo, torneoId, { cerrado })
  return (
    <Link
      href={`/organizador/${otro.slug}/jugadores`}
      data-testid="tarjeta-del-otro-formato"
      style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 72, padding: '12px 16px', marginTop: 20, borderRadius: 16, background: 'var(--bg-surface)', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}
    >
      <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: '50%', background: 'var(--bg)', border: '2px solid var(--brand)', flexShrink: 0 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 21V4l9 4-9 4" /><path d="M4 21h10" />
        </svg>
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{titulo}</span>
        <span style={{ display: 'block', fontSize: 14, color: 'var(--text-2)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bajada}</span>
      </span>
      <span aria-hidden="true" style={{ color: 'var(--text-2)', fontSize: 20 }}>›</span>
    </Link>
  )
}
