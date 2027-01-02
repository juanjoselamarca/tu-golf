'use client'

import { useRef, type ReactNode } from 'react'
import { campoGrandeStyle, etiquetaPasoStyle, opcionSueltaStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { AlertTriangle } from '@/components/icons'
import { alternarPlus, esTextoPlus } from '@/golf/handicap-index-range'
import { FONT_SIZE } from '@/lib/font-size'

/** El error de un campo: ícono y una línea. */
export function ErrorDelCampo({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6, fontSize: FONT_SIZE.small, lineHeight: 1.35, color: 'var(--error-fg)' }}>
      <AlertTriangle size={18} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none' }} />
      {children}
    </p>
  )
}

interface Props {
  id: string
  etiqueta: string
  texto: string
  onTexto: (t: string) => void
  /** `decimal` para un índice, `numeric` para un HCP: cada uno abre su teclado numérico. */
  teclado: 'decimal' | 'numeric'
  ejemplo: string
  error: string | null
  enfocar?: boolean
}

/** Un índice o un HCP escrito con el teclado numérico, que no trae el «+»: lo pone el botón «Plus». */
export function CampoConPlus({ id, etiqueta, texto, onTexto, teclado, ejemplo, error, enfocar }: Props) {
  const campo = useRef<HTMLInputElement>(null)
  const plus = esTextoPlus(texto)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label htmlFor={id} style={etiquetaPasoStyle}>{etiqueta}</label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          ref={campo}
          id={id}
          type="text"
          inputMode={teclado}
          autoComplete="off"
          autoFocus={enfocar}
          placeholder={ejemplo}
          value={texto}
          onChange={e => onTexto(e.target.value)}
          aria-invalid={error != null}
          aria-describedby={error != null ? `${id}-error` : undefined}
          style={{ ...campoGrandeStyle, flex: 1, minWidth: 0, fontVariantNumeric: 'tabular-nums' }}
        />
        <button
          type="button"
          aria-pressed={plus}
          aria-label={`${etiqueta} plus`}
          onClick={() => { onTexto(alternarPlus(texto)); campo.current?.focus() }}
          style={{ ...opcionSueltaStyle(plus), flex: 'none', minWidth: 72 }}
        >
          Plus
        </button>
      </div>
      {error != null && <ErrorDelCampo id={`${id}-error`}>{error}</ErrorDelCampo>}
    </div>
  )
}
