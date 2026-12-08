'use client'

// components/CierreDelTorneo.tsx
//
// Paso «Cierre» con el torneo ya cerrado: compartir el resultado y, en un evento de dos formatos, el acceso al otro
// torneo («Sigue: Padre-Hijo»). «Ver leaderboard» vive en la barra fija del panel: no se repite acá (simulación LB Open
// 08-dic: aparecía dos veces y faltaba compartir).

import type { ReactNode } from 'react'
import { ShareButton } from '@/components/share/ShareButton'
import type { SharePayload } from '@/golf/share/types'

export const TEXTO_COMPARTIR_RESULTADO = 'Compartir resultado'

export function CierreDelTorneo({ compartir, otroFormato }: { compartir: SharePayload | null; otroFormato: ReactNode }) {
  return (
    <div data-testid="cierre-del-torneo" style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 16 }}>
      {compartir && <ShareButton payload={compartir} label={TEXTO_COMPARTIR_RESULTADO} variant="nav" size="lg" fullWidth />}
      {otroFormato}
    </div>
  )
}
