'use client'

import { AlertTriangle } from '@/components/icons'
import type { EstadoDeCancha } from '../../hooks/useSetupDeCancha'
import { BotonReintentar } from '../BotonReintentar'
import { avisoQueFalta, avisoQueFrena } from '../estilos'

/** Lo que hay que saber de la cancha elegida: que sus tees no cargaron (con «Reintentar») o que sus datos son parciales. */
export function AvisosDeLaCancha({ setup }: { setup: Pick<EstadoDeCancha, 'error' | 'details' | 'reintentar'> }) {
  return (
    <>
      {setup.error && (
        // Sin los tees de la cancha no hay HCP ni tee que elegir: la ronda no sigue hasta cargarlos.
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div role="alert" style={{ ...avisoQueFrena, fontWeight: 600 }}>No pudimos cargar los tees.</div>
          <BotonReintentar onReintentar={setup.reintentar} />
        </div>
      )}
      {setup.details && !setup.details.has_holes && (
        <div role="note" style={{ ...avisoQueFalta, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left' }}>
          <AlertTriangle size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none', color: 'var(--status-warn-fg)' }} />
          Datos parciales: el scoring puede no ser exacto.
        </div>
      )}
    </>
  )
}
