'use client'

import { etiquetaPasoStyle, opcionSueltaStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import { FONT_SIZE } from '@/lib/font-size'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'
import { nombresDeTees } from '../pantalla/nombre-de-tee'
import { MuestraDeTee } from './MuestraDeTee'

interface Props {
  tees: CourseTee[]
  /** A un varón no se le ofrece el Rojo: es solo de damas. */
  genero: string | null
  tee: string | null
  onTee: (tee: string) => void
}

export function TeeDeLaFicha({ tees, genero, tee, onTee }: Props) {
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
    </div>
  )
}
