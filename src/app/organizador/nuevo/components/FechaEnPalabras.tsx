'use client'

// La fecha elegida, en palabras, bajo el selector de fecha: el selector del teléfono usa el formato del idioma del
// sistema (en inglés «12/10/2026» es el 10 de diciembre y en Chile se lee 12 de octubre). C1, Juanjo 07-dic.

import { fechaEnPalabras } from '@/lib/fecha-chile'
import { helperStyle } from '../styles'

export function FechaEnPalabras({ fecha }: { fecha: string | null | undefined }) {
  const texto = fechaEnPalabras(fecha, true)
  if (!texto) return null
  return (
    <p data-testid="fecha-en-palabras" style={helperStyle}>
      {texto.charAt(0).toUpperCase() + texto.slice(1)}
    </p>
  )
}
