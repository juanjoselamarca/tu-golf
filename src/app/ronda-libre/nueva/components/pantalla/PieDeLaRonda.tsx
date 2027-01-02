'use client'

import type { CSSProperties } from 'react'
import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { AlertTriangle } from '@/components/icons'
import { CARGANDO_LA_CANCHA } from '../../hooks/bloqueo-de-nueva-ronda'
import type { EstadoDelCta } from '../../hooks/texto-del-cta'
import { BotonReintentar } from '../BotonReintentar'
import { estiloDeAviso } from '../estilos'

/** El pie pegado abajo de «Nueva ronda»: lo usan esta pantalla y las vistas de la de dos pasos. */
export const pieStyle: CSSProperties = {
  // Sobre la barra inferior de la app, como el pie de «Crear torneo» (`DraftFooter`): con bottom 0 la barra lo
  // tapaba y el botón solo se veía al llegar al final. Sin barra, el safe-area lo saca de la zona del gesto.
  position: 'sticky', bottom: 'var(--bottom-nav-height)', zIndex: 5, margin: '0 -16px',
  // Abajo, además, lo que sobresale el botón redondo de «Jugar»: taparía el botón.
  // `--pie-aire` y `--pie-boton` los achica la pantalla de dos pasos en los teléfonos bajos (`.nueva-ronda-dos-pasos`, globals.css).
  padding: 'var(--pie-aire, 12px) 16px max(calc(var(--pie-aire, 12px) + var(--bottom-nav-overhang)), calc(12px + env(safe-area-inset-bottom, 0px) - var(--bottom-nav-height)))',
  background: 'var(--bg)', borderTop: '1px solid var(--border)',
  // La barra inferior es traslúcida: la de dos pasos pinta el fondo del pie también debajo de ella, para que la lista no se
  // transparente entre sus íconos.
  boxShadow: 'var(--pie-bajo-la-barra, none)',
  display: 'flex', flexDirection: 'column', gap: 'var(--pie-separacion, 6px)',
}

/** El botón de oro del pie. */
export const botonDelPieStyle = (habilitado: boolean, creando: boolean): CSSProperties =>
  ({ ...botonDeOroStyle(habilitado, creando), minHeight: 'var(--pie-boton, 52px)' })

/** Dice qué falta y se toca: contorno y letra de marca, sin el relleno del que crea. */
const queResuelveStyle: CSSProperties = { border: '1.5px solid var(--brand-on-bg)', color: 'var(--brand-on-bg)', cursor: 'pointer' }

/**
 * El botón de la pantalla, pegado abajo: dice adónde lleva («Ir al hoyo 10») o qué falta. El detalle del problema va en
 * un `role="status"` siempre montado (uno que aparece junto con su texto no siempre se anuncia). Ahí va también, solo para el
 * lector de pantalla, qué falta: lo que se ve en el botón no se anuncia, y «Reintenta» sin la causa no dice nada.
 *
 * El detalle y «Reintentar» van en una fila ARRIBA del botón: el pie crece hacia arriba y el botón nunca cambia de lugar.
 * Con `onResolver`, el botón que nombra una falta se toca y abre dónde arreglarla; no va en oro: no crea la ronda.
 * Cargando, la fila conserva su alto: un segundo toque donde estaba «Reintentar» cae en ella y no en la pantalla de atrás.
 */
export function PieDeLaRonda({ cta, creando, onCrear, onReintentar, onResolver }: {
  cta: EstadoDelCta; creando: boolean; onCrear: () => void; onReintentar?: () => void; onResolver?: () => void
}) {
  const detalle = cta.problema?.detalle ?? null
  const resuelve = cta.habilitado ? undefined : onResolver
  const conLugar = !!onReintentar || cta.problema?.titulo === CARGANDO_LA_CANCHA.titulo
  return (
    <div style={pieStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: conLugar ? 48 : undefined }}>
        <div role="status" style={{ ...estiloDeAviso(cta.problema), flex: 1, minWidth: 0, textAlign: onReintentar ? 'left' : 'center' }}>
          {/* En la línea del texto y no en su propia columna: con letra grande a 320 px el detalle cabe en dos líneas. */}
          {onReintentar && <AlertTriangle size={18} strokeWidth={1.75} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-4px', marginRight: 4, color: 'var(--error-fg)' }} />}
          {cta.problema && <span className="sr-only">{cta.problema.titulo}. </span>}
          <span id="nueva-ronda-aviso">{detalle}</span>
        </div>
        {onReintentar && <BotonReintentar alLado onReintentar={onReintentar} />}
      </div>
      <button
        id="nueva-ronda-cta"
        type="button"
        disabled={!cta.habilitado && !resuelve}
        aria-describedby={detalle ? 'nueva-ronda-aviso' : undefined}
        onClick={resuelve ?? onCrear}
        style={{ ...botonDelPieStyle(cta.habilitado, creando), ...(resuelve ? queResuelveStyle : null) }}
      >
        {cta.texto}
      </button>
    </div>
  )
}
