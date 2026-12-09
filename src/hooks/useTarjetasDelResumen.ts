'use client'

import { useState } from 'react'
import type { PanelFedegolfVM, UltimaRondaVM } from '@/lib/mi-golf/view-models'

export type PanelDeTarjetas = 'ronda' | 'fedegolf'

/**
 * Qué muestra primero «Tus tarjetas»: la última ronda; si no hay ninguna y el jugador tiene
 * vínculo FedeGolf, sus tarjetas oficiales (lo único que hay para ver). Con el vínculo por
 * reconectar abre en FedeGolf: ahí está el aviso y el botón para arreglarlo.
 */
export function panelInicial(ultima: UltimaRondaVM, fedegolf: PanelFedegolfVM): PanelDeTarjetas {
  if (fedegolf.estado === 'ok' && fedegolf.vinculo.estado === 'requiere_reconexion') return 'fedegolf'
  const sinRonda = ultima.estado === 'vacio'
  const conVinculo = fedegolf.estado === 'ok' && fedegolf.vinculo.estado !== 'no_vinculado'
  return sinRonda && conVinculo ? 'fedegolf' : 'ronda'
}

/** Estado de «Tus tarjetas»: panel visible, hoyo a hoyo abierto y lista completa FedeGolf abierta. */
export function useTarjetasDelResumen(ultima: UltimaRondaVM, fedegolf: PanelFedegolfVM) {
  const [panel, setPanel] = useState<PanelDeTarjetas>(() => panelInicial(ultima, fedegolf))
  const [hoyosAbiertos, setHoyosAbiertos] = useState(false)
  const [todasAbiertas, setTodasAbiertas] = useState(false)
  return {
    panel,
    elegirPanel: setPanel,
    hoyosAbiertos,
    alternarHoyos: () => setHoyosAbiertos((v) => !v),
    todasAbiertas,
    abrirTodas: () => setTodasAbiertas(true),
    cerrarTodas: () => setTodasAbiertas(false),
  }
}
