'use client'

import { formatearHandicap } from '@/golf/handicap-index-range'
import { FONT_SIZE } from '@/lib/font-size'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { JugadorDelPaso2 } from '../../hooks/usePasoDeJugadores'
import { formulaDelHcp } from '../pantalla/formula-del-hcp'

/** El HCP que da su índice con su tee, a 18 hoyos, y la cuenta con que sale. Con el HCP a mano no hay cuenta que mostrar. */
export function ResultadoDeLaFicha({ jugador, nueva }: { jugador: JugadorDelPaso2; nueva: NuevaRonda }) {
  const { indice, hcp, hcpManual, tee } = jugador
  if (hcp == null || indice == null || hcpManual != null) return null
  const datos = nueva.handicap.datosParaMostrar(tee)
  const a18 = nueva.forma.holes === 9
  return (
    <div style={{ padding: '12px 16px', borderRadius: 12, background: 'var(--status-open-bg)', color: 'var(--text)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: FONT_SIZE.body }}>{a18 ? 'HCP a 18 hoyos' : 'HCP en esta ronda'}</span>
        <span style={{ fontSize: FONT_SIZE.stat, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatearHandicap(hcp)}</span>
      </div>
      {datos && <p style={{ margin: '4px 0 0', fontSize: FONT_SIZE.small, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{formulaDelHcp(indice, datos)}</p>}
      {a18 && <p style={{ margin: '4px 0 0', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>En 9 hoyos {jugador.esCreador ? 'recibes' : 'recibe'} cerca de la mitad.</p>}
    </div>
  )
}
