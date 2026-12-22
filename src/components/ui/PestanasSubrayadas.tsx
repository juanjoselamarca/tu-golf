'use client'

// src/components/ui/PestanasSubrayadas.tsx
//
// Las pestañas del sistema de diseño (DESIGN.md §14.5): tablist con una línea fina debajo, la activa en
// `--brand-on-bg` 700 con subrayado de 2 px, las otras en `--text-2` 500; 44 px de alto, 14 px fijo, sin cortar el
// nombre. Un punto de 8 px tras el nombre marca algo de esa pestaña (un error en editar, un match en juego en la llave)
// y se dice en el nombre accesible. Flechas izquierda/derecha, Inicio y Fin con activación automática (WAI-ARIA).
// Si no caben (una llave de 64: seis rondas), se desplazan y la activa queda siempre a la vista.
//
// La usan «Editar torneo» (`BarraDePasos`, modo `pestanas`) y la llave de match play del en vivo.

import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react'

export interface PestanaSubrayada<K extends string> {
  clave: K
  titulo: string
  /** id de la pestaña (el panel lo cita en `aria-labelledby`). */
  idPestana: string
  /** id del panel que controla (`aria-controls`). */
  idPanel: string
  testId?: string
  /** El punto tras el nombre: su color y cómo se dice («Cancha, con un error»). */
  punto?: { color: string; nombreAccesible: string; testId?: string }
}

export function PestanasSubrayadas<K extends string>({ pestanas, actual, onIr, etiqueta }: {
  pestanas: readonly PestanaSubrayada<K>[]
  actual: K
  onIr: (clave: K) => void
  etiqueta: string
}) {
  const idActual = pestanas.find((p) => p.clave === actual)?.idPestana
  const lista = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    // La pestaña activa a la vista dentro de la fila: se desplaza SOLO la fila (`scrollLeft`), nunca la página
    // (`scrollIntoView` también movía la página hasta las pestañas al cambiar de ronda o de paso).
    const fila = lista.current
    const tab = idActual ? document.getElementById(idActual) : null
    if (!fila || !tab || !fila.contains(tab)) return
    const izq = tab.offsetLeft // la fila es su offsetParent (position: relative)
    const der = izq + tab.offsetWidth
    if (izq < fila.scrollLeft) fila.scrollLeft = izq
    else if (der > fila.scrollLeft + fila.clientWidth) fila.scrollLeft = der - fila.clientWidth
  }, [idActual])

  const alTeclado = (ev: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = pestanas.length
    const destino =
      ev.key === 'ArrowRight' ? (i + 1) % n
      : ev.key === 'ArrowLeft' ? (i - 1 + n) % n
      : ev.key === 'Home' ? 0
      : ev.key === 'End' ? n - 1
      : null
    if (destino == null) return
    ev.preventDefault()
    const p = pestanas[destino]
    onIr(p.clave)
    document.getElementById(p.idPestana)?.focus()
  }

  return (
    <div ref={lista} role="tablist" aria-label={etiqueta} style={pestanasStyle}>
      {pestanas.map((p, i) => {
        const activa = p.clave === actual
        return (
          <button
            key={p.clave}
            type="button"
            role="tab"
            id={p.idPestana}
            aria-controls={p.idPanel}
            aria-selected={activa}
            tabIndex={activa ? 0 : -1}
            aria-label={p.punto ? p.punto.nombreAccesible : undefined}
            data-testid={p.testId}
            onClick={() => onIr(p.clave)}
            onKeyDown={(ev) => alTeclado(ev, i)}
            style={{
              ...pestanaStyle,
              color: activa ? 'var(--brand-on-bg)' : 'var(--text-2)',
              fontWeight: activa ? 700 : 500,
              borderBottom: `2px solid ${activa ? 'var(--brand-on-bg)' : 'transparent'}`,
            }}
          >
            {p.titulo}
            {p.punto && <span aria-hidden="true" data-testid={p.punto.testId} style={{ ...puntoStyle, background: p.punto.color }} />}
          </button>
        )
      })}
    </div>
  )
}

// La línea fina va como sombra interior (no como borde): la activa la tapa con su subrayado de 2 px aunque la fila se
// desplace (un borde con margen −1 quedaba recortado por el desplazamiento).
const pestanasStyle: CSSProperties = {
  position: 'relative', display: 'flex', gap: 4, boxShadow: 'inset 0 -1px 0 var(--border)', overflowX: 'auto', scrollbarWidth: 'none',
}

// 14 px fijo (Secundario, DESIGN.md §4): la escala no tiene 15 px, y a 14 «Lo básico · Cancha · Cómo se juega» cabe
// entero en 320 (medido en la captura del e2e de punta a punta).
const pestanaStyle: CSSProperties = {
  appearance: 'none',
  flex: '1 0 auto',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  minHeight: 44,
  margin: 0,
  padding: '0 4px',
  border: 'none',
  background: 'transparent',
  fontFamily: 'inherit',
  fontSize: 14,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}

const puntoStyle: CSSProperties = { width: 8, height: 8, borderRadius: '50%', flexShrink: 0 }
