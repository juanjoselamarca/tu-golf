'use client'

/**
 * src/components/en-vivo/CifraQueCorre.tsx
 *
 * Un número entero que corre del valor viejo al nuevo (1,1 s, ease-out cúbico) cuando la actualización se anima;
 * si no, muestra el nuevo. Números tabulares (no baila el ancho mientras corre). `sufijo`: « %» del GWI.
 */

import type { CSSProperties } from 'react'
import { useCifraQueCorre } from '@/hooks/en-vivo/useCifraQueCorre'

export function CifraQueCorre({ valor, desde, animar, version, sufijo = '', className, style }: {
  valor: number
  desde: number | null
  animar: boolean
  version: number
  sufijo?: string
  className?: string
  style?: CSSProperties
}) {
  const mostrado = useCifraQueCorre(valor, { desde, animar, version })
  return (
    <span className={className} style={{ fontVariantNumeric: 'tabular-nums lining-nums', ...style }}>
      {mostrado}{sufijo}
    </span>
  )
}
