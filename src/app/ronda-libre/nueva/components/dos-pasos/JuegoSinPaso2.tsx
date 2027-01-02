'use client'

import { AlertTriangle } from '@/components/icons'
import { avisoQueFalta } from '../estilos'
import { PieDeVista } from './PieDeVista'

/** Equipos, Timba y Skins todavía no tienen su paso 2 (etapa 6 del plan): se dice y se vuelve, sin un botón que cree algo a medias. */
export function JuegoSinPaso2({ onCambiar }: { onCambiar: () => void }) {
  return (
    <>
      <div role="note" style={{ ...avisoQueFalta, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left' }}>
        <AlertTriangle size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none', color: 'var(--status-warn-fg)' }} />
        Este formato todavía no se puede crear en esta pantalla.
      </div>
      <PieDeVista cta={{ texto: 'Cambiar formato', habilitado: true, problema: null }} onSeguir={onCambiar} />
    </>
  )
}
