'use client'

import type { CSSProperties } from 'react'
import { Pencil } from '@/components/icons'
import { formatearHandicap, formatearIndice } from '@/golf/handicap-index-range'
import { FONT_SIZE } from '@/lib/font-size'
import { tieneMalElIndice, type JugadorDelPaso2 } from '../../hooks/usePasoDeJugadores'
import { LogoDeCuenta } from './LogoDeCuenta'
import { MuestraDeTee } from './MuestraDeTee'

/** Con qué juega: lo que va bajo el nombre. Sin índice, nada: lo pide la caja del HCP. */
function conQueJuega({ hcpManual, indice }: JugadorDelPaso2): string | null {
  if (hcpManual != null) return 'HCP a mano'
  return indice == null ? null : `Índice ${formatearIndice(indice)}`
}

/** 72 px, y crece si con la letra grande una palabra no cabe: el nombre del tee pasa a otra línea, no se corta. */
const cajaStyle: CSSProperties = {
  flex: 'none', width: 'min-content', minWidth: 72, minHeight: 52, padding: '4px 2px', borderRadius: 12, border: '1px solid var(--campo, var(--border-md))',
  background: 'var(--input-bg, var(--bg-surface))', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
}

/** El HCP a 18 hoyos y el tee con que sale; sin índice, la caja lo pide, salvo que en esta carta no le sirva. */
function CajaDelHcp({ jugador, nombreDelTee }: { jugador: JugadorDelPaso2; nombreDelTee: string | null }) {
  const aMano = jugador.hcpManual != null
  const pideIndice = jugador.indice == null && !aMano && !jugador.sinHcp
  return (
    <span
      style={{
        ...cajaStyle,
        ...(pideIndice ? { border: '1.5px dashed var(--brand-on-bg)' } : null),
        ...(aMano ? { border: '1.5px solid var(--brand-on-bg)', background: 'var(--status-open-bg)' } : null),
      }}
    >
      {pideIndice
        ? <span style={{ fontSize: FONT_SIZE.small, fontWeight: 700, color: 'var(--brand-on-bg)' }}>Índice</span>
        : <span style={{ fontSize: FONT_SIZE.h2, fontWeight: 700, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>{jugador.hcp != null ? formatearHandicap(jugador.hcp) : '—'}</span>}
      {jugador.tee && nombreDelTee && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>
          <MuestraDeTee tee={jugador.tee} lado={9} />
          <span style={{ lineHeight: 1.2 }}>{nombreDelTee}</span>
        </span>
      )}
    </span>
  )
}

interface Props {
  jugador: JugadorDelPaso2
  neto: boolean
  /** Cómo se nombra su tee en esta cancha. */
  nombreDelTee: string | null
  /** La cancha publica tees: si no tiene el suyo, lo puede elegir. */
  hayTees: boolean
  onAbrir: () => void
}

/** Un jugador de la ronda. Toda la fila abre su ficha; en gross, quien no tiene nada que corregir (el creador) no es un botón. */
export function FilaDelJugador({ jugador, neto, nombreDelTee, hayTees, onAbrir }: Props) {
  const faltaTee = jugador.tee == null
  // Mal escrito frena la ronda también en gross: se dice en su fila y su ficha lo deja corregir.
  const indiceMalo = tieneMalElIndice(jugador, neto)
  const editable = neto || !jugador.esCreador || indiceMalo || (faltaTee && hayTees)
  const nombre = jugador.nombre || 'Tú'
  const debajo = faltaTee ? 'Elige tee' : indiceMalo ? 'Revisa el índice' : neto ? conQueJuega(jugador) : null
  const contenido = (
    <>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: FONT_SIZE.body, fontWeight: 600 }}>{nombre}</span>
          {jugador.conCuenta && <LogoDeCuenta />}
          {jugador.esCreador && jugador.nombre && <span style={{ flex: 'none', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>(tú)</span>}
        </span>
        {debajo && (
          <span style={{ display: 'block', marginTop: 2, fontSize: FONT_SIZE.small, color: faltaTee || indiceMalo ? 'var(--error-fg)' : 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
            {debajo}
          </span>
        )}
      </span>
      {neto && <CajaDelHcp jugador={jugador} nombreDelTee={nombreDelTee} />}
      <span style={{ flex: 'none', width: 20, display: 'grid', placeItems: 'center', color: 'var(--text-2)' }}>
        {editable && <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />}
      </span>
    </>
  )
  const filaStyle: CSSProperties = {
    width: '100%', minHeight: neto ? 68 : 56, padding: '8px 0', display: 'flex', alignItems: 'center', gap: 12,
    color: 'var(--text)', fontFamily: 'inherit', textAlign: 'left',
  }
  return (
    <li style={{ listStyle: 'none', borderBottom: '1px solid var(--border)' }}>
      {editable
        ? <button type="button" onClick={onAbrir} style={{ ...filaStyle, appearance: 'none', border: 0, background: 'transparent', cursor: 'pointer' }}>{contenido}</button>
        : <div style={filaStyle}>{contenido}</div>}
    </li>
  )
}
