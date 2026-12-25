'use client'

import { useEffect, useRef, type KeyboardEvent } from 'react'
import { PESTANAS_DEL_PANEL, type PestanaDelPanel } from '../hooks/usePestanaDelPanel'
import { FONT_SIZE } from '@/lib/font-size'

/** id del panel de una pestaña (lo referencia `aria-controls`). */
export const idDelPanelDePestana = (clave: PestanaDelPanel) => `panel-paso-${clave}`
export const idDeLaPestana = (clave: PestanaDelPanel) => `pestana-paso-${clave}`

interface Props {
  vigente: PestanaDelPanel
  onCambiar: (p: PestanaDelPanel) => void
  /** El nombre de una pestaña en este torneo, si no es el de siempre (con llave, «Grupos» es «Llave»). */
  etiquetas?: Partial<Record<PestanaDelPanel, string>>
}

/**
 * Las cinco pestañas del panel (diseño v26): control segmentado de 44 px con la vigente en blanco. Teclado como
 * un tablist de ARIA: flechas izquierda/derecha, Inicio y Fin recorren y seleccionan.
 */
export function PestanasDelPanel({ vigente, onCambiar, etiquetas }: Props) {
  const lista = useRef<HTMLDivElement>(null)
  // Bajo 360 px (iPhone SE con zoom) puede no caber: la vigente siempre queda a la vista.
  useEffect(() => {
    lista.current?.querySelector<HTMLButtonElement>(`#${idDeLaPestana(vigente)}`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [vigente])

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
              // A 390 px caben las cinco («Cierre» se cortaba con 10 px por lado): se encogen hasta el texto.
              flex: '1 1 auto', minHeight: 44, padding: '0 6px', borderRadius: 10,
              border: activa ? '1px solid var(--border)' : '1px solid transparent',
              background: activa ? 'var(--bg-surface)' : 'transparent',
              boxShadow: activa ? 'var(--shadow-sm)' : 'none',
              color: activa ? 'var(--text)' : 'var(--text-2)',
              fontWeight: activa ? 700 : 500, fontSize: FONT_SIZE.small, whiteSpace: 'nowrap', cursor: 'pointer',
            }}
          >
            {etiquetas?.[clave] ?? etiqueta}
          </button>
        )
      })}
    </div>
  )
}
