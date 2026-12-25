'use client'

import { useContext, useEffect } from 'react'
import { EnLaPestana } from '../hooks/contextoDelPanel'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  categorias: ReadonlyArray<{ id: string; name: string }>
  elegida: string
  onElegir: (id: string) => void
  /** «Equipo» en la copa (Junior/Senior); «Categoría» en el resto. */
  etiqueta: 'Equipo' | 'Categoría'
  /** Color del punto de cada opción (el del lado en una copa); null = sin punto. */
  colorDe?: (id: string) => string | null
  /** Se tocó «Agregar» sin elegir (en la copa no viene ninguno marcado): el selector lo pide. */
  pidiendo?: boolean
}

/** Ancla para llevar el selector a la vista cuando falta elegir. */
export const ID_SELECTOR_DE_EQUIPO_DEL_ALTA = 'selector-equipo-del-alta'

/**
 * A qué equipo (o categoría) entra el jugador que se agrega. Antes no había cómo elegirlo y todo alta caía en la
 * primera categoría: en el Ryder, cada invitado quedaba Junior. Con una sola categoría no hay nada que elegir.
 */
export function SelectorDeEquipoDelAlta({ categorias, elegida, onElegir, etiqueta, colorDe, pidiendo = false }: Props) {
  // En la copa el equipo se elige cada vez. La hoja parte sin elegir al abrirla; la caja de la pestaña, al aparecer.
  const enLaPestana = useContext(EnLaPestana)
  useEffect(() => { if (enLaPestana && etiqueta === 'Equipo') onElegir('') }, [enLaPestana, etiqueta, onElegir])
  if (categorias.length < 2) return null
  return (
    <div id={ID_SELECTOR_DE_EQUIPO_DEL_ALTA} style={{ marginTop: 16 }}>
      <div id="equipo-del-alta" style={{ fontSize: FONT_SIZE.body, color: 'var(--text-2)', fontWeight: 500, marginBottom: 8 }}>{etiqueta}</div>
      <div role="radiogroup" aria-labelledby="equipo-del-alta" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {categorias.map((c) => {
          const activa = c.id === elegida
          const color = colorDe?.(c.id) ?? null
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={activa}
              onClick={() => onElegir(c.id)}
              title={c.name}
              style={{
                flex: '1 1 0', minWidth: 120, minHeight: 48, borderRadius: 12, fontSize: FONT_SIZE.body, fontWeight: activa ? 700 : 500,
                border: `${activa ? 2 : 1}px solid ${activa ? 'var(--brand)' : 'var(--border)'}`,
                background: activa ? 'var(--gold-soft)' : 'var(--bg-surface)', color: 'var(--text)', cursor: 'pointer',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '0 12px',
              }}
            >
              {color && <span aria-hidden style={{ width: 12, height: 12, borderRadius: '50%', background: color, flexShrink: 0 }} />}
              {/* Un nombre largo («Senior Club de Golf Los Leones») en una línea con «…»: la primera palabra distingue. */}
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
            </button>
          )
        })}
      </div>
      {pidiendo && (
        <p role="alert" style={{ fontSize: FONT_SIZE.body, color: 'var(--error-fg)', margin: '8px 0 0', fontWeight: 500 }}>
          Elige {etiqueta === 'Equipo' ? 'el equipo' : 'la categoría'} antes de agregarlo.
        </p>
      )}
    </div>
  )
}
