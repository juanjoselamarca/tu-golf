import Link from 'next/link'
import { ChevronRight, Flag } from '@/components/icons'
import { rutaPanelDelEvento } from '@/golf/torneo/entrada-del-evento'
import type { VinculoDelPanel } from '@/lib/data/torneos-dos-formatos'
import { FONT_SIZE } from '@/lib/font-size'

/** «Torneo 1 de 2» según el orden de la portada (el primero arriba). */
export function ordenEnElEvento(v: Pick<VinculoDelPanel, 'primero'>, torneoId: string): 1 | 2 {
  return v.primero.id === torneoId ? 1 : 2
}

/**
 * En Preparar de un torneo del evento: a qué evento pertenece y el camino a su panel, la casa del evento (Juanjo 9-dic).
 * El nombre, el orden, la portada y separar los torneos se manejan allá, no torneo por torneo.
 */
export function TarjetaDelEvento({ vinculo, torneoId }: { vinculo: VinculoDelPanel; torneoId: string }) {
  return (
    <Link
      href={rutaPanelDelEvento(vinculo.slug)}
      data-testid="tarjeta-del-evento"
      style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 72, padding: '12px 16px', marginTop: 20, borderRadius: 16, background: 'var(--bg-surface)', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}
    >
      <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: '50%', background: 'var(--bg)', border: '2px solid var(--brand)', flexShrink: 0 }}>
        <Flag size={18} color="var(--brand-on-bg)" />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--text-2)' }}>
          Torneo {ordenEnElEvento(vinculo, torneoId)} de 2 del evento
        </span>
        <span style={{ display: 'block', fontWeight: 700, fontSize: FONT_SIZE.body, marginTop: 2, overflowWrap: 'anywhere' }}>{vinculo.nombre}</span>
        <span style={{ display: 'block', fontSize: FONT_SIZE.small, color: 'var(--brand-on-bg)', fontWeight: 600, marginTop: 2 }}>Ir al panel del evento</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" style={{ color: 'var(--text-2)', flexShrink: 0 }} />
    </Link>
  )
}
