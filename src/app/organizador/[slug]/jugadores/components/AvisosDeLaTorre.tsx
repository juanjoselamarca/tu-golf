'use client'

// components/AvisosDeLaTorre.tsx
//
// Los avisos de lectura de la torre (no cargó / datos viejos), compartidos por «En juego» (`TorreDeControl`) y «Cierre»
// (`TarjetasPorFinalizar`): los dos leen `useTorreDeControl` y dicen lo mismo cuando la lectura falla.

import type { LecturaDeLaTorre } from '../hooks/useTorreDeControl'
import { FONT_SIZE } from '@/lib/font-size'

export const tarjeta = {
  background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px',
  display: 'flex', flexDirection: 'column', gap: 12,
} as const
export const botonBase = {
  minHeight: 52, borderRadius: 14, fontFamily: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 700, cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', padding: '0 16px',
} as const
/** «Actualizando…»: el botón sigue a la vista (mismo alto), pero no se puede tocar de nuevo. */
export const enEspera = { cursor: 'default', opacity: 0.7 } as const

interface Reintento { reintentar: () => Promise<void>; reintentando: boolean }

/** La torre no se pudo leer nunca: lo dice y ofrece reintentar. */
export function TorreSinCargar({ reintentar, reintentando }: Reintento) {
  return (
    <div role="alert" style={{ ...tarjeta, alignItems: 'center', textAlign: 'center' }}>
      <p style={{ margin: 0, color: 'var(--text)', fontSize: FONT_SIZE.body }}>No pudimos cargar cómo van las salidas.</p>
      <button
        type="button"
        onClick={() => { void reintentar() }}
        disabled={reintentando}
        style={{ ...botonBase, background: 'transparent', color: 'var(--brand-on-bg)', border: '1.5px solid var(--brand-on-bg)', ...(reintentando ? enEspera : null) }}
      >
        {reintentando ? 'Actualizando…' : 'Reintentar'}
      </button>
    </div>
  )
}

/** La torre se leyó, pero lo que muestra es viejo: «Sin conexión · datos de las HH:MM» (o solo los resultados). */
export function TorreDesactualizada({ lectura, reintentar, reintentando }: Reintento & { lectura: Extract<LecturaDeLaTorre, { estado: 'listo' }> }) {
  return (
    <div
      role="status"
      data-testid="torre-desactualizada"
      style={{ ...tarjeta, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '4px 4px 4px 16px' }}
    >
      <span style={{ fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)' }}>
        {lectura.soloFaltanResultados
          ? 'Resultados de los matches sin actualizar'
          : lectura.horaDeLosDatos ? `Sin conexión · datos de las ${lectura.horaDeLosDatos}` : 'Sin conexión'}
      </span>
      <button
        type="button"
        onClick={() => { void reintentar() }}
        disabled={reintentando}
        style={{ ...botonBase, minHeight: 44, fontSize: FONT_SIZE.body, padding: '0 12px', background: 'transparent', border: 'none', color: 'var(--brand-on-bg)', ...(reintentando ? enEspera : null) }}
      >
        {reintentando ? 'Actualizando…' : 'Reintentar'}
      </button>
    </div>
  )
}
