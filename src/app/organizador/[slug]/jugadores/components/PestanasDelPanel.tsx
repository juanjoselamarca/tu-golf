'use client'

import { useRef, type KeyboardEvent } from 'react'
import { PESTANAS_DEL_PANEL, type PestanaDelPanel } from '../hooks/usePestanaDelPanel'

/** id del panel de una pestaña (lo referencia `aria-controls`). */
export const idDelPanelDePestana = (clave: PestanaDelPanel) => `panel-paso-${clave}`
export const idDeLaPestana = (clave: PestanaDelPanel) => `pestana-paso-${clave}`

interface Props {
  vigente: PestanaDelPanel
  onCambiar: (p: PestanaDelPanel) => void
}

/**
 * Las cinco pestañas del panel (diseño v26): control segmentado de 44 px con la vigente en blanco. Teclado como
 * un tablist de ARIA: flechas izquierda/derecha, Inicio y Fin recorren y seleccionan.
 */
export function PestanasDelPanel({ vigente, onCambiar }: Props) {
  const lista = useRef<HTMLDivElement>(null)

  const alTeclado = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = PESTANAS_DEL_PANEL.findIndex((p) => p.clave === vigente)
    const n = PESTANAS_DEL_PANEL.length
    const destino =
      e.key === 'ArrowRight' ? (i + 1) % n
      : e.key === 'ArrowLeft' ? (i - 1 + n) % n
      : e.key === 'Home' ? 0
      : e.key === 'End' ? n - 1
      : null
    if (destino == null) return
    e.preventDefault()
    const clave = PESTANAS_DEL_PANEL[destino].clave
    onCambiar(clave)
    lista.current?.querySelector<HTMLButtonElement>(`#${idDeLaPestana(clave)}`)?.focus()
  }

  return (
    <div
      ref={lista}
      role="tablist"
      aria-label="Pasos del torneo"
      onKeyDown={alTeclado}
      style={{
        display: 'flex', gap: 2, padding: 4, borderRadius: 14,
        background: 'var(--surface-soft)', border: '1px solid var(--border)',
        overflowX: 'auto', scrollbarWidth: 'none',
      }}
    >
      {PESTANAS_DEL_PANEL.map(({ clave, etiqueta }) => {
        const activa = clave === vigente
        return (
          <button
            key={clave}
            id={idDeLaPestana(clave)}
            type="button"
            role="tab"
            aria-selected={activa}
            aria-controls={idDelPanelDePestana(clave)}
            tabIndex={activa ? 0 : -1}
            onClick={() => onCambiar(clave)}
            style={{
              flex: '1 0 auto', minHeight: 44, padding: '0 10px', borderRadius: 10,
              border: activa ? '1px solid var(--border)' : '1px solid transparent',
              background: activa ? 'var(--bg-surface)' : 'transparent',
              boxShadow: activa ? 'var(--shadow-sm)' : 'none',
              color: activa ? 'var(--text)' : 'var(--text-2)',
              fontWeight: activa ? 700 : 500, fontSize: 14, whiteSpace: 'nowrap', cursor: 'pointer',
            }}
          >
            {etiqueta}
          </button>
        )
      })}
    </div>
  )
}
