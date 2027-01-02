'use client'

import { etiquetaPasoStyle, opcionSueltaStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { AlertTriangle } from '@/components/icons'
import { teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import { FONT_SIZE } from '@/lib/font-size'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'
import type { EstadoDeCancha } from '../../hooks/useSetupDeCancha'
import { BotonReintentar } from '../BotonReintentar'
import { nombresDeTees } from '../pantalla/nombre-de-tee'
import { MuestraDeTee } from './MuestraDeTee'

interface Props {
  tees: CourseTee[]
  /** A un varón no se le ofrece el Rojo: es solo de damas. */
  genero: string | null
  tee: string | null
  onTee: (tee: string) => void
  setup: Pick<EstadoDeCancha, 'rojoSinLeer' | 'releyendo' | 'reintentar'>
}

/** ¿A este jugador le falta el Rojo porque no se pudo leer? */
export const leFaltaElRojo = (setup: Pick<EstadoDeCancha, 'rojoSinLeer'>, genero: string | null) =>
  !!setup.rojoSinLeer && !teeNoExisteParaElGenero('rojo', genero)

export function TeeDeLaFicha({ tees, genero, tee, onTee, setup }: Props) {
  const nombreDe = nombresDeTees(tees)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span id="ficha-tee" style={etiquetaPasoStyle}>Tee</span>
      <div role="group" aria-labelledby="ficha-tee" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 8.5em), 1fr))', gap: 8, fontSize: FONT_SIZE.body }}>
        {tees.filter(t => !teeNoExisteParaElGenero(t.nombre, genero)).map(t => {
          const valor = t.nombre.toLowerCase()
          const elegido = tee === valor
          return (
            <button
              key={valor}
              type="button"
              aria-pressed={elegido}
              onClick={() => onTee(valor)}
              style={{ ...opcionSueltaStyle(elegido), minHeight: 48, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left' }}
            >
              <MuestraDeTee tee={t.nombre} />
              {nombreDe(valor)}
            </button>
          )
        })}
      </div>
      {leFaltaElRojo(setup, genero) && (
        <div role="note" style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, fontSize: FONT_SIZE.body, color: 'var(--text)' }}>
          <AlertTriangle size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none', color: 'var(--status-warn-fg)' }} />
          <span style={{ flex: 1, minWidth: 0 }}>Rojo no cargó</span>
          <BotonReintentar onReintentar={setup.reintentar} alLado apagado={setup.releyendo} />
        </div>
      )}
    </div>
  )
}
