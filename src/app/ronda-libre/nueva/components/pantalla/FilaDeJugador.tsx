'use client'

import type { CSSProperties, ReactNode } from 'react'
import { Pencil } from '@/components/icons'
import { swatchDeTee } from '@/golf/courses/tee-colors'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { FONT_SIZE } from '@/lib/font-size'

/** Iniciales para el círculo de la fila («Ana Rojas» → «AR»); sin nombre, el número del jugador. */
export function inicialesDe(nombre: string, numero: number): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return String(numero)
  const letras = palabras.length === 1 ? palabras[0].slice(0, 2) : `${palabras[0][0]}${palabras[palabras.length - 1][0]}`
  return letras.toUpperCase()
}

export function Avatar({ texto, vacio = false }: { texto: string; vacio?: boolean }) {
  return (
    <span
      aria-hidden
      style={{
        flex: 'none', width: 40, height: 40, borderRadius: '50%',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: FONT_SIZE.small, fontWeight: 700, letterSpacing: 0.3,
        color: vacio ? 'var(--text-3)' : 'var(--brand-on-bg)',
        background: vacio ? 'transparent' : 'var(--status-open-bg)',
        border: vacio ? '1px dashed var(--border-md)' : 'none',
      }}
    >
      {texto}
    </span>
  )
}

const botonSinEstilo: CSSProperties = {
  appearance: 'none', fontFamily: 'inherit', cursor: 'pointer', flex: 'none',
}

/** El tee del jugador: punto de color y nombre; sin tee, «Elige tee» en rojo (la ronda no se crea sin él). */
export function PildoraDeTee({ tee, nombre, onTocar, etiqueta }: {
  tee: string | null
  nombre: string | null
  onTocar: () => void
  etiqueta: string
}) {
  const muestra = swatchDeTee(tee)
  const falta = tee == null
  return (
    <button
      type="button"
      onClick={onTocar}
      aria-label={etiqueta}
      style={{
        ...botonSinEstilo,
        display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 10px',
        borderRadius: 999, background: 'transparent', fontSize: FONT_SIZE.body, fontWeight: 600,
        color: falta ? 'var(--error-fg)' : 'var(--text)',
        border: falta ? '1.5px solid var(--error-fg)' : '1px solid var(--border)',
      }}
    >
      {!falta && (
        <span
          aria-hidden
          style={{
            width: 12, height: 12, borderRadius: '50%', flex: 'none',
            background: muestra?.swatch ?? 'var(--text-3)',
            border: muestra?.border ? `1px solid ${muestra.border}` : 'none',
          }}
        />
      )}
      {falta ? 'Elige tee' : nombre}
    </button>
  )
}

/**
 * El cuadro del HCP (neto): el número del motor, siempre a 18 hoyos, o el HCP a mano. Sin índice, un cuadro punteado
 * «Índice» que lo pide; con índice pero sin dato todavía (cargando, sin tee), «—». El lápiz avisa que se puede tocar.
 */
export function CajaDelHcp({ indice, hcp, aMano, onTocar, etiqueta }: {
  indice: number | null
  hcp: number | null
  aMano: boolean
  onTocar: () => void
  etiqueta: string
}) {
  const sinIndice = indice == null && !aMano
  return (
    <button
      type="button"
      onClick={onTocar}
      aria-label={etiqueta}
      style={{
        ...botonSinEstilo,
        position: 'relative', width: 64, height: 48, borderRadius: 10,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontVariantNumeric: 'tabular-nums',
        fontSize: sinIndice ? FONT_SIZE.caption : FONT_SIZE.h2, fontWeight: sinIndice ? 600 : 700,
        color: sinIndice ? 'var(--brand-on-bg)' : 'var(--text)',
        background: aMano ? 'var(--status-open-bg)' : 'var(--bg-surface)',
        border: sinIndice ? '1.5px dashed var(--brand-gold)' : aMano ? '1.5px solid var(--brand)' : '1px solid var(--border-md)',
      }}
    >
      {!sinIndice && <Pencil size={11} aria-hidden style={{ position: 'absolute', top: 5, right: 5, color: 'var(--brand-on-bg)' }} />}
      {sinIndice ? 'Índice' : hcp != null ? formatearHandicap(hcp) : '—'}
    </button>
  )
}

/** En gross no hay cuadro de HCP: el lápiz abre la hoja del jugador (teléfono, quitar). */
export function BotonEditar({ onTocar, etiqueta }: { onTocar: () => void; etiqueta: string }) {
  return (
    <button
      type="button"
      onClick={onTocar}
      aria-label={etiqueta}
      style={{
        ...botonSinEstilo, width: 44, height: 44, border: 'none', background: 'transparent',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--brand-on-bg)',
      }}
    >
      <Pencil size={18} aria-hidden />
    </button>
  )
}

/** Una fila de la lista: círculo, nombre (o su campo) y a la derecha el tee y el HCP. */
export function FilaDeJugador({ avatar, nombre, derecha, debajo }: {
  avatar: ReactNode
  nombre: ReactNode
  derecha?: ReactNode
  debajo?: ReactNode
}) {
  return (
    <li style={{ listStyle: 'none', borderBottom: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 64, padding: '8px 0' }}>
        {avatar}
        <div style={{ flex: 1, minWidth: 0 }}>{nombre}</div>
        {derecha && <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>{derecha}</div>}
      </div>
      {debajo}
    </li>
  )
}
