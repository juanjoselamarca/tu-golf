'use client'

import { Portal } from '@/components/ui/Portal'
import { useBottomAnchors, type BottomAnchors } from '@/hooks/useBottomAnchors'

/** Separación del aviso al borde inferior útil (viewport o barra de navegación). */
const BOTTOM_NOTICE_GAP_PX = 16

/** z-index base del aviso cuando nada ocupa el borde inferior. */
const BOTTOM_NOTICE_Z_INDEX = 90

/**
 * Posición del aviso inferior, entero en pantalla y SIEMPRE tocable:
 *  - sin nada anclado abajo (sin sesión, sin banner): bottom = max(16px, zona
 *    segura), nunca más alto que el viewport (390×844 con la barra de Safari,
 *    review V2).
 *  - con anclas (la barra inferior fija de la app con sesión, el banner de
 *    instalación de la PWA): se apoya sobre la más alta (su alto ya incluye la
 *    zona segura) y queda por encima de todas en el orden de apilado — nunca
 *    por debajo de 90 aunque un ancla tenga z-index auto. Antes quedaba debajo
 *    de la barra (review #449 C-A) o del banner (review 5, I-1) y "Entendido"
 *    no se podía tocar.
 */
export function bottomNoticeStyle(anchors: BottomAnchors | null) {
  const bottom = anchors ? `${anchors.inset + BOTTOM_NOTICE_GAP_PX}px` : `max(${BOTTOM_NOTICE_GAP_PX}px, env(safe-area-inset-bottom, 0px))`
  // Piso de 96px: con el teléfono horizontal y el banner arriba, el alto libre
  // puede quedar en ~38px y "Entendido" sólo se alcanzaría haciendo scroll.
  const maxHeight = anchors
    ? `max(96px, calc(100dvh - ${anchors.inset + BOTTOM_NOTICE_GAP_PX * 2}px))`
    : `calc(100dvh - ${BOTTOM_NOTICE_GAP_PX * 2}px - env(safe-area-inset-bottom, 0px))`
  return {
    position: 'fixed', left: '12px', right: '12px',
    zIndex: anchors ? Math.max(BOTTOM_NOTICE_Z_INDEX, anchors.zIndex + 1) : BOTTOM_NOTICE_Z_INDEX,
    bottom, maxHeight,
    overflowY: 'auto', boxSizing: 'border-box',
    background: 'var(--bg-surface)', color: 'var(--text)',
    borderRadius: '14px',
    padding: '14px 16px', boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
    fontFamily: 'var(--font-dm-sans)',
  } as const
}

/**
 * Aviso anclado abajo (modo compacto no tiene espacio para texto inline).
 *
 * Portal a <body>: dentro del marcador un ancestro con transform/filter
 * convierte a position:fixed en relativo a ese ancestro y el aviso quedaba 25px
 * debajo del viewport (captura iOS 15 390×844, review V2). Desde <body> el
 * viewport es el de verdad; la posición sale de bottomNoticeStyle (viewport o
 * lo que esté anclado abajo, medido del DOM) y nunca excede el alto de la
 * pantalla (scroll interno si hiciera falta).
 */
export function BottomNotice({ text, tone = 'neutral', onClose }: { text: string; tone?: 'neutral' | 'error'; onClose: () => void }) {
  const anchors = useBottomAnchors()
  return (
    <Portal>
      <div
        role={tone === 'error' ? 'alert' : 'status'}
        onClick={(e) => { e.preventDefault(); e.stopPropagation() }}
        style={{
          ...bottomNoticeStyle(anchors),
          border: `1px solid ${tone === 'error' ? 'rgba(220,38,38,0.35)' : 'var(--border)'}`,
        }}
      >
        <div style={{ fontSize: '13px', color: tone === 'error' ? 'var(--error, #ef4444)' : 'var(--text-2)', lineHeight: 1.5, fontWeight: tone === 'error' ? 600 : 400 }}>
          {text}
        </div>
        <button
          onClick={onClose}
          style={{
            marginTop: '12px', width: '100%', minHeight: '44px', borderRadius: '10px',
            background: 'var(--brand)', color: 'var(--brand-dark)', border: 'none',
            fontSize: '13px', fontWeight: 700, cursor: 'pointer',
            fontFamily: 'var(--font-dm-sans)',
          }}
        >
          Entendido
        </button>
      </div>
    </Portal>
  )
}
