'use client'

import { useState, type ReactNode } from 'react'
import { ChevronDown } from '@/components/icons'
import { colores } from '../estilos'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * Rótulo secundario de los paneles de juego (Timba, Skins): caption de DESIGN.md §4 (13/500, en oración; el caption
 * «12 px uppercase» está prohibido).
 */
export const caption = { fontSize: FONT_SIZE.caption, fontWeight: 500, color: colores.texto2 }

/** Título de cada regla de un panel de juego: el mismo estilo para todas (en oración, 14/600). */
export const tituloDePerilla = { fontSize: FONT_SIZE.small, fontWeight: 600, color: colores.texto }

export function TituloDePerilla({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return htmlFor
    ? <label htmlFor={htmlFor} style={tituloDePerilla}>{children}</label>
    : <span style={tituloDePerilla}>{children}</span>
}

/** Botón de dos estados de los paneles de juego (chips y segmentos): activo = tinta llena, como en la maqueta. */
export function pastilla(activa: boolean) {
  return {
    minHeight: '44px', padding: '0 16px', fontSize: FONT_SIZE.small, fontWeight: 600, cursor: 'pointer',
    background: activa ? colores.texto : 'transparent', color: activa ? colores.tarjeta : colores.texto2,
  }
}

/** Una regla con interruptor a la derecha. `nota`: la explicación en una línea. */
export function Fila({ etiqueta, nota, children }: { etiqueta: string; nota?: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', minHeight: '44px' }}>
      <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <span style={nota ? tituloDePerilla : { fontSize: FONT_SIZE.small, color: colores.texto }}>{etiqueta}</span>
        {nota && <span style={{ fontSize: FONT_SIZE.caption, color: colores.texto2, lineHeight: 1.4 }}>{nota}</span>}
      </span>
      {children}
    </div>
  )
}

/** Una regla con opciones excluyentes (una fila de pastillas). `nota`: la explicación en una línea. */
export function Opciones<T extends string | number>({ titulo, nota, valor, opciones, onCambiar, columnas }: {
  titulo: string; nota?: string; valor: T; opciones: { valor: T; etiqueta: string }[]; onCambiar: (v: T) => void
  /** Grilla de anchos iguales (p. ej. 3 × 2 para seis porcentajes); sin esto, una fila que se reparte. */
  columnas?: number
}) {
  return (
    <div role="group" aria-label={titulo} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <span style={tituloDePerilla}>{titulo}</span>
      {nota && <span style={{ fontSize: FONT_SIZE.caption, color: colores.texto2, lineHeight: 1.4 }}>{nota}</span>}
      <div style={columnas
        ? { display: 'grid', gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))`, gap: '8px' }
        : { display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {opciones.map(o => (
          <button
            key={o.valor}
            type="button"
            aria-pressed={valor === o.valor}
            onClick={() => onCambiar(o.valor)}
            style={{
              ...pastilla(valor === o.valor), flex: '1 1 auto', borderRadius: '10px',
              border: `1px solid ${valor === o.valor ? colores.texto : colores.borde}`,
            }}
          >
            {o.etiqueta}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Chips de puntos especiales (Timba y Skins): uno por tipo, se prenden y apagan. */
export function SelectorPuntosEspeciales<T extends string>({ tipos, nombre, activo, onAlternar }: {
  tipos: readonly T[]; nombre: (t: T) => string; activo: (t: T) => boolean; onAlternar: (t: T) => void
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      {tipos.map(t => {
        const on = activo(t)
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            onClick={() => onAlternar(t)}
            style={{ ...pastilla(on), borderRadius: '22px', border: `1px solid ${on ? colores.texto : colores.borde}` }}
          >
            {on ? '✓' : '+'} {nombre(t)}
          </button>
        )
      })}
    </div>
  )
}

/**
 * «Más reglas» de un juego (Timba, Skins): lo que casi nadie cambia, plegado. `resumen`: qué hay adentro, en una línea,
 * para que nadie tenga que abrirlo para saber si le sirve.
 */
export function MasReglas({ resumen, children }: { resumen: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div>
      <button
        type="button"
        aria-expanded={abierto}
        onClick={() => setAbierto(v => !v)}
        style={{
          width: '100%', minHeight: '48px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          border: 0, background: 'transparent', padding: '0 4px', color: colores.texto, cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <span style={{ fontSize: FONT_SIZE.body, fontWeight: 600 }}>Más reglas</span>
          <span style={{ fontSize: FONT_SIZE.caption, color: colores.texto2 }}>{resumen}</span>
        </span>
        <ChevronDown size={20} aria-hidden="true" style={{ transform: abierto ? 'rotate(180deg)' : undefined, transition: 'transform 0.15s' }} />
      </button>
      {abierto && <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '8px 4px 0' }}>{children}</div>}
    </div>
  )
}
