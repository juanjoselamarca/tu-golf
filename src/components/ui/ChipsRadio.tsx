'use client'

import { Check } from 'lucide-react'
import { useId, useRef, type CSSProperties, type KeyboardEvent } from 'react'

interface Props {
  etiqueta: string
  estiloEtiqueta?: CSSProperties
  opciones: ReadonlyArray<{ valor: string; texto: string }>
  valor: string | null
  onElegir: (valor: string) => void
  deshabilitado?: boolean
  /** Aviso del envío (`useAvisoDeCampo`): `idCampo` va en el chip que recibe el foco; `idAviso` describe al grupo. */
  idCampo?: string
  idAviso?: string
}

const PASO: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** Elegir UNA opción corta con chips de 44 px (radiogroup: Tab entra una vez, las flechas cambian). */
export function ChipsRadio({ etiqueta, estiloEtiqueta, opciones, valor, onElegir, deshabilitado = false, idCampo, idAviso }: Props) {
  const idEtiqueta = useId()
  const botones = useRef<Array<HTMLButtonElement | null>>([])
  const elegida = opciones.findIndex(o => o.valor === valor)
  const enfocable = Math.max(elegida, 0)

  const alTeclear = (e: KeyboardEvent, i: number) => {
    const paso = PASO[e.key]
    if (!paso) return
    e.preventDefault()
    const destino = (i + paso + opciones.length) % opciones.length
    botones.current[destino]?.focus()
    onElegir(opciones[destino].valor)
  }

  return (
    <div>
      <span id={idEtiqueta} style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)', marginBottom: '8px', ...estiloEtiqueta }}>
        {etiqueta}
      </span>
      <div role="radiogroup" aria-labelledby={idEtiqueta} aria-invalid={idAviso != null || undefined} aria-describedby={idAviso} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {opciones.map((o, i) => {
          const activo = i === elegida
          return (
            <button
              key={o.valor}
              id={i === enfocable ? idCampo : undefined}
              ref={el => { botones.current[i] = el }}
              type="button"
              role="radio"
              aria-checked={activo}
              tabIndex={i === enfocable ? 0 : -1}
              disabled={deshabilitado}
              onClick={() => onElegir(o.valor)}
              onKeyDown={e => alTeclear(e, i)}
              style={{
                position: 'relative', padding: '10px 20px', borderRadius: '24px', minHeight: '44px', maxWidth: '100%',
                border: `1px solid ${activo ? 'var(--brand-on-bg)' : 'var(--input-border)'}`,
                background: activo ? 'var(--brand-on-bg)' : 'var(--bg)',
                color: activo ? 'var(--on-brand-on-bg)' : 'var(--text-2)',
                fontSize: '14px', fontWeight: activo ? 600 : 400,
                cursor: deshabilitado ? 'not-allowed' : 'pointer', transition: 'all 0.15s',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {/* Bajo el sol el relleno dorado sobre claro no alcanza 3:1: el check marca la elegida sin depender del color.
                  Absoluto: elegir no ensancha el chip ni mueve los demás. */}
              {activo && <Check size={14} strokeWidth={3.5} aria-hidden="true" style={{ position: 'absolute', left: '4px', top: '50%', transform: 'translateY(-50%)' }} />}
              {o.texto}
            </button>
          )
        })}
      </div>
    </div>
  )
}
