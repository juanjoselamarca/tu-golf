'use client'

import { AlertTriangle } from '@/components/icons'
import { teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import { FONT_SIZE } from '@/lib/font-size'
import type { EstadoDeCancha } from '../hooks/useSetupDeCancha'
import { BotonReintentar } from './BotonReintentar'

export type LecturaDelRojo = Pick<EstadoDeCancha, 'rojoSinLeer' | 'releyendo' | 'reintentar'>

/** ¿A este jugador le falta el Rojo porque no se pudo leer? */
export const leFaltaElRojo = (setup: Pick<EstadoDeCancha, 'rojoSinLeer'>, genero: string | null) =>
  !!setup.rojoSinLeer && !teeNoExisteParaElGenero('rojo', genero)

/** La fila que va en el lugar del Rojo cuando la carta de damas no se pudo leer, en las dos pantallas. */
export function RojoNoCargo({ setup }: { setup: LecturaDelRojo }) {
  return (
    <div role="note" style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, fontSize: FONT_SIZE.body, color: 'var(--text)' }}>
      <AlertTriangle size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none', color: 'var(--status-warn-fg)' }} />
      <span style={{ flex: 1, minWidth: 0 }}>Rojo no cargó</span>
      <BotonReintentar onReintentar={setup.reintentar} alLado apagado={setup.releyendo} />
    </div>
  )
}
