'use client'

import type { CSSProperties, ReactNode } from 'react'
import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { EstadoDelCta } from '../../hooks/texto-del-cta'
import { estiloDeAviso } from '../estilos'

/** El pie pegado abajo de «Nueva ronda»: lo usan esta pantalla y las vistas de la de dos pasos. */
export const pieStyle: CSSProperties = {
  // Sobre la barra inferior de la app, como el pie de «Crear torneo» (`DraftFooter`): con bottom 0 la barra lo
  // tapaba y el botón solo se veía al llegar al final. Sin barra, el safe-area lo saca de la zona del gesto.
  position: 'sticky', bottom: 'var(--bottom-nav-height)', zIndex: 5, margin: '0 -16px',
  // Abajo, además, lo que sobresale el botón redondo de «Jugar»: tapaba la línea que explica por qué no se puede.
  // `--pie-aire` y `--pie-boton` los achica la pantalla de dos pasos en los teléfonos bajos (`.nueva-ronda-dos-pasos`, globals.css).
  padding: 'var(--pie-aire, 12px) 16px max(calc(var(--pie-aire, 12px) + var(--bottom-nav-overhang)), calc(12px + env(safe-area-inset-bottom, 0px) - var(--bottom-nav-height)))',
  background: 'var(--bg)', borderTop: '1px solid var(--border)',
  display: 'flex', flexDirection: 'column', gap: 'var(--pie-separacion, 6px)',
}

/** El botón de oro del pie. */
export const botonDelPieStyle = (habilitado: boolean, creando: boolean): CSSProperties =>
  ({ ...botonDeOroStyle(habilitado, creando), minHeight: 'var(--pie-boton, 52px)' })

/**
 * El botón de la pantalla, pegado abajo: dice adónde lleva («Ir al hoyo 10») o qué falta. El detalle del problema va en
 * un `role="status"` siempre montado (uno que aparece junto con su texto no siempre se anuncia).
 */
export function PieDeLaRonda({ cta, creando, onCrear, extra }: { cta: EstadoDelCta; creando: boolean; onCrear: () => void; extra?: ReactNode }) {
  const detalle = cta.problema?.detalle ?? null
  return (
    <div style={pieStyle}>
      <button
        id="nueva-ronda-cta"
        type="button"
        disabled={!cta.habilitado}
        aria-describedby={detalle ? 'nueva-ronda-aviso' : undefined}
        onClick={onCrear}
        style={botonDelPieStyle(cta.habilitado, creando)}
      >
        {cta.texto}
      </button>
      <div id="nueva-ronda-aviso" role="status" style={{ ...estiloDeAviso(cta.problema), textAlign: 'center' }}>
        {detalle}
      </div>
      {extra}
    </div>
  )
}
