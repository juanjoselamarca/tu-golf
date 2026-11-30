'use client'

import type { GrupoSaveStatus } from '../hooks/useGrupoScoreSave'

/** Color de la barra fina de arriba según el envío: dorado enviando, verde enviado, rojo con error. */
export function colorDeBarraDeGuardado(estado: Exclude<GrupoSaveStatus, 'idle'>): string {
  return estado === 'saving' ? '#C4992A' : estado === 'saved' ? '#00e676' : '#ff4444'
}

/** Barra de 3 px fija arriba del scorer de grupo mientras se envían los golpes. En reposo no se pinta. */
export function BarraDeGuardado({ estado }: { estado: GrupoSaveStatus }) {
  if (estado === 'idle') return null
  return (
    <div
      data-testid="barra-de-guardado"
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 20,
        height: '3px', transition: 'opacity 0.3s',
        background: colorDeBarraDeGuardado(estado),
        opacity: estado === 'saved' ? 0.6 : 1,
        animation: estado === 'saving' ? 'savePulse 1s ease infinite' : 'none',
      }}
    />
  )
}
