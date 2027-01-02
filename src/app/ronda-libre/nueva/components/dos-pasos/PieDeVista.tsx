'use client'

import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { EstadoDelCta } from '../../hooks/texto-del-cta'
import { estiloDeAviso } from '../estilos'
import { pieStyle } from '../pantalla/PieDeLaRonda'

/**
 * El botón de una vista que no crea la ronda («Elegir jugadores», «Listo»), pegado abajo. Si algo falta, el botón lo nombra
 * y el detalle va arriba en un `role="status"` siempre montado. `nueva-ronda-cta` queda solo para el botón que crea.
 */
export function PieDeVista({ cta, onSeguir }: { cta: EstadoDelCta; onSeguir: () => void }) {
  const detalle = cta.problema?.detalle ?? null
  return (
    <div style={{ ...pieStyle, marginTop: 'auto' }}>
      <div id="nueva-ronda-falta" role="status" style={{ ...estiloDeAviso(cta.problema), textAlign: 'center' }}>{detalle}</div>
      <button
        type="button"
        disabled={!cta.habilitado}
        aria-describedby={detalle ? 'nueva-ronda-falta' : undefined}
        onClick={onSeguir}
        style={botonDeOroStyle(cta.habilitado, false)}
      >
        {cta.texto}
      </button>
    </div>
  )
}
