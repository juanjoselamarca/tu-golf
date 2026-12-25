import Link from 'next/link'
import { ChevronRight, Flag } from '@/components/icons'
import { etiquetaDeLosHoyos } from '@/golf/torneo/dos-formatos'
import type { VinculoDelPanel } from '@/lib/data/torneos-dos-formatos'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * «Después del Ryder» / «Antes del Padre-Hijo»: el otro torneo del evento, según el orden de la portada. Con este ya
 * cerrado y el otro a continuación, «Sigue: Padre-Hijo» (lo que el organizador tiene que hacer ahora).
 */
export function otroDelVinculo(v: VinculoDelPanel, torneoId: string, { cerrado = false }: { cerrado?: boolean } = {}) {
  const soyElPrimero = v.primero.id === torneoId
  const este = soyElPrimero ? v.primero : v.segundo
  const otro = soyElPrimero ? v.segundo : v.primero
  // «Sigue: Padre-Hijo» ya nombra al otro: la bajada no lo repite.
  if (cerrado && soyElPrimero) return { otro, titulo: `Sigue: ${otro.name}`, bajada: etiquetaDeLosHoyos(otro) }
  return {
    otro,
    titulo: `${soyElPrimero ? 'Después de' : 'Antes de'} ${este.name}`,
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
        <Flag size={18} color="var(--brand-on-bg)" />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 700, fontSize: FONT_SIZE.body, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{titulo}</span>
        <span style={{ display: 'block', fontSize: FONT_SIZE.small, color: 'var(--text-2)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bajada}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" style={{ color: 'var(--text-2)', flexShrink: 0 }} />
    </Link>
  )
}
