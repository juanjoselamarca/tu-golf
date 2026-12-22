'use client'

// src/app/torneo/[slug]/en-vivo/formats/GwiDeLaPareja.tsx
// El GWI de una pareja del Padre-Hijo (diseño cerrado 10-dic, SPEC §1): el % en 15px/700 con la flecha de 13px de su
// último movimiento delante (▲ verde subió, ▼ roja bajó, nada si no cambió). La flecha va en una caja de ancho fijo
// (`ANCHO_FLECHA`) y sin flecha esa caja queda vacía: la columna mide lo mismo con o sin flechas y la tabla no salta
// cuando aparece la primera. La cifra corre
// solo en una actualización animada; si no, salta. Sin puntos de variación ni barras.

import { CifraQueCorre } from '@/components/en-vivo/CifraQueCorre'
import { flechaDelGwi, type Sentido } from '@/lib/en-vivo/transiciones'

// Caja de 13 px + 1 px de separación = los mismos 14 px que antes (10 + 4): la columna GWI no le quita ancho al nombre.
const ANCHO_FLECHA = '13px'
const CAJA_FLECHA: React.CSSProperties = { display: 'inline-block', width: ANCHO_FLECHA, textAlign: 'center', fontSize: '13px', lineHeight: 1 }

export function GwiDeLaPareja({ valor, desde, sentido, animar, version }: {
  valor: number
  desde: number | null
  sentido: Sentido
  animar: boolean
  version: number
}) {
  const flecha = flechaDelGwi(sentido)
  return (
    <span data-testid="gwi-de-la-pareja" style={{ display: 'inline-flex', justifyContent: 'flex-end', alignItems: 'baseline', gap: '1px', whiteSpace: 'nowrap' }}>
      {flecha ? (
        <>
          <span aria-hidden data-flecha={sentido > 0 ? 'sube' : 'baja'} style={{ ...CAJA_FLECHA, color: flecha.color }}>{flecha.simbolo}</span>
          <span className="sr-only">{flecha.texto}</span>
        </>
      ) : (
        <span aria-hidden data-hueco-flecha style={CAJA_FLECHA} />
      )}
      <CifraQueCorre valor={valor} desde={desde} animar={animar} version={version} sufijo={' %'} style={{ fontSize: '15px', fontWeight: 700 }} />
    </span>
  )
}
