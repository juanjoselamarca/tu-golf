'use client'

import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { FONT_SIZE } from '@/lib/font-size'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { PasoDeJugadores } from '../../hooks/usePasoDeJugadores'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { FichaDeJugador } from './FichaDeJugador'
import { tituloDeHojaStyle } from './estilos-de-hoja'
import { useBloqueosDeLaFicha } from './useBloqueosDeLaFicha'

/** La ficha de alguien que ya está en la ronda. Lo que se cambia queda al tiro; con algo mal escrito no se cierra con «Listo». */
export function HojaDeFicha({ nueva, nav, paso2 }: { nueva: NuevaRonda; nav: Navegacion; paso2: PasoDeJugadores }) {
  const [porCorregir, onBloquea] = useBloqueosDeLaFicha()
  const jugador = paso2.enFicha
  const nombre = jugador?.nombre || 'Tú'
  const cerrar = () => { if (!porCorregir) nav.cerrar() }
  const quien = jugador?.esCreador ? 'Tú' : jugador?.conCuenta ? 'Con cuenta en Golfers+' : 'Sin cuenta'
  return (
    <BottomSheet
      abierto={nav.hoja === 'ficha' && jugador != null}
      onCerrar={cerrar}
      etiqueta={`Ficha de ${nombre}`}
      pie={(
        <div style={{ display: 'flex', gap: 8 }}>
          {jugador && !jugador.esCreador && (
            <button
              type="button"
              onClick={() => { nav.cerrar(); paso2.quitarJugador(jugador.id) }}
              style={{ ...botonDeOroStyle(false, false), flex: '1 1 0', color: 'var(--error-fg)', cursor: 'pointer' }}
            >
              Quitar
            </button>
          )}
          <button type="button" disabled={porCorregir} onClick={cerrar} style={{ ...botonDeOroStyle(!porCorregir, false), flex: '1 1 0' }}>Listo</button>
        </div>
      )}
    >
      {jugador && (
        <>
          <h2 style={{ ...tituloDeHojaStyle, marginBottom: 0, overflowWrap: 'anywhere' }}>{nombre}</h2>
          {quien !== nombre && <p style={{ margin: '2px 0 0', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{quien}</p>}
          <div style={{ height: 16 }} />
          <FichaDeJugador key={jugador.id} jugador={jugador} nueva={nueva} onCambio={c => paso2.cambiarJugador(jugador.id, c)} onBloquea={onBloquea} />
        </>
      )}
    </BottomSheet>
  )
}
