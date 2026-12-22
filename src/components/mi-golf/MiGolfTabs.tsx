'use client'

// Barra de pestañas de Mi Golf: Resumen · Rondas · Torneos. Cada pestaña es una sección server
// que streamea en su <Suspense>; aquí solo se elige cuál se ve (y queda en `?tab=`).
import type { ReactNode } from 'react'
import { usePestanaMiGolf } from '@/hooks/usePestanaMiGolf'
import { PESTANAS_MI_GOLF, type PestanaMiGolf } from '@/lib/mi-golf/pestanas'

const NOMBRES: Record<PestanaMiGolf, string> = { resumen: 'Resumen', rondas: 'Rondas', torneos: 'Torneos' }

type Props = Record<PestanaMiGolf, ReactNode> & { inicial?: PestanaMiGolf }

export function MiGolfTabs({ inicial = 'resumen', ...paneles }: Props) {
  const { activa, cambiar } = usePestanaMiGolf(inicial)
  return (
    <>
      <div
        role="tablist"
        aria-label="Mi Golf"
        style={{
          display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', borderBottom: '1px solid var(--border)',
          position: 'sticky', top: 'var(--navbar-height)', background: 'var(--bg)', zIndex: 10,
          padding: '0 16px', maxWidth: 640, margin: '0 auto',
        }}
      >
        {PESTANAS_MI_GOLF.map((p) => {
          const activo = activa === p
          return (
            <button
              key={p}
              id={`mg-tab-${p}`}
              type="button"
              role="tab"
              aria-selected={activo}
              aria-controls={`mg-panel-${p}`}
              onClick={() => cambiar(p)}
              style={{
                minHeight: 48, background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                fontSize: 16, fontWeight: activo ? 600 : 500, color: activo ? 'var(--text)' : 'var(--text-2)',
                borderBottom: activo ? '2px solid var(--brand-on-bg)' : '2px solid transparent',
              }}
            >
              {NOMBRES[p]}
            </button>
          )
        })}
      </div>
      {PESTANAS_MI_GOLF.map((p) => (
        <div key={p} id={`mg-panel-${p}`} role="tabpanel" aria-labelledby={`mg-tab-${p}`} hidden={activa !== p}>
          {paneles[p]}
        </div>
      ))}
    </>
  )
}
