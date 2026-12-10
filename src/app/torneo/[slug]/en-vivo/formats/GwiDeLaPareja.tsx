'use client'

// src/app/torneo/[slug]/en-vivo/formats/GwiDeLaPareja.tsx
// El GWI de una pareja del Padre-Hijo (diseño cerrado 10-dic, SPEC §1): el % en 15px/700 con la flecha de 11px de su
// último movimiento delante (▲ verde subió, ▼ roja bajó, nada si no cambió). La cifra corre solo en una
// actualización animada; si no, salta. Sin puntos de variación ni barras.

import { CifraQueCorre } from '@/components/en-vivo/CifraQueCorre'
import { flechaDelGwi, type Sentido } from '@/lib/en-vivo/transiciones'

export function GwiDeLaPareja({ valor, desde, sentido, animar, version }: {
  valor: number
  desde: number | null
  sentido: Sentido
  animar: boolean
  version: number
}) {
  const flecha = flechaDelGwi(sentido)
  return (
    <span data-testid="gwi-de-la-pareja" style={{ display: 'inline-flex', justifyContent: 'flex-end', alignItems: 'baseline', gap: '4px', whiteSpace: 'nowrap' }}>
      {flecha && (
        <>
          <span aria-hidden data-flecha={sentido > 0 ? 'sube' : 'baja'} style={{ fontSize: '11px', lineHeight: 1, color: flecha.color }}>{flecha.simbolo}</span>
          <span className="sr-only">{flecha.texto}</span>
        </>
      )}
      <CifraQueCorre valor={valor} desde={desde} animar={animar} version={version} sufijo={' %'} style={{ fontSize: '15px', fontWeight: 700 }} />
    </span>
  )
}
