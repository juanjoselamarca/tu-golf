'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useDialogFocus } from '@/hooks/useDialogFocus'
import { Portal, Z_OVERLAY, Z_OVERLAY_BACKDROP } from './Portal'

/** Arrastre hacia abajo (px) desde el que soltar cierra la hoja. */
export const UMBRAL_CIERRE_ARRASTRE = 80

/** Movimiento (px) desde el que el gesto queda fijado a un eje. Por debajo, todavía no se sabe qué quiere el dedo. */
export const UMBRAL_EJE_DEL_GESTO = 10

/**
 * El eje de un gesto según cuánto se movió el dedo: `null` mientras no pasa el umbral; después, el que domina. Un
 * empate es vertical (bajar la hoja). Una tabla que desliza de lado con algo de caída es horizontal y nunca cierra.
 */
export function ejeDelGesto(dx: number, dy: number): 'horizontal' | 'vertical' | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < UMBRAL_EJE_DEL_GESTO) return null
  return Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical'
}

interface Props {
  abierto: boolean
  onCerrar: () => void
  /** Nombre accesible del diálogo (lo lee el lector de pantalla al abrir). */
  etiqueta: string
  /** Ocupa toda la pantalla (sin esquinas, sin tirador ni arrastre): para pantallas con su propio encabezado. */
  pantallaCompleta?: boolean
  children: ReactNode
  /**
   * Lo que va siempre a la vista abajo (un «Listo»): pegado al borde inferior de la hoja, sobre su fondo, aunque el
   * contenido sea largo y scrollee. Usa el mismo relleno de la hoja (no se copia afuera).
   */
  pie?: ReactNode
}

/** Relleno de la hoja: lo comparten el cuerpo y el `pie` pegado abajo. */
const RELLENO_LATERAL = '20px'
const RELLENO_INFERIOR = 'calc(24px + env(safe-area-inset-bottom))'

/**
 * Hoja inferior modal (fuente única para el patrón "bottom sheet" del asistente). Se cierra tocando fuera,
 * con Escape o deslizándola hacia abajo; el contenido decide si además trae un botón Cerrar. Montada en `body`
 * (`Portal`) para anclarse al viewport. Trampa de foco real (`useDialogFocus`): el foco entra al abrir, Tab no
 * se escapa al fondo y al cerrar vuelve a quien la abrió.
 */
export function BottomSheet({ abierto, onCerrar, etiqueta, pantallaCompleta = false, children, pie }: Props) {
  const hoja = useRef<HTMLDivElement>(null)
  // Dónde empezó el gesto (null: la hoja tenía scroll y el gesto es para scrollear) y a qué eje quedó fijado.
  const inicio = useRef<{ x: number; y: number } | null>(null)
  const eje = useRef<'horizontal' | 'vertical' | null>(null)
  const [arrastre, setArrastre] = useState(0)
  // El padre suele pasar una flecha nueva en cada render: con ella en las dependencias de `useDialogFocus`, el
  // foco saldría y volvería a entrar a la hoja en cada render. Se pasa una función estable que lee la última.
  const cerrar = useRef(onCerrar)
  useEffect(() => { cerrar.current = onCerrar }, [onCerrar])
  const cerrarEstable = useCallback(() => cerrar.current(), [])

  // Foco (fuente única `useDialogFocus`): entra a la hoja al abrir, Tab y Shift+Tab ciclan dentro, Escape cierra
  // y al cerrar vuelve a quien la abrió.
  useDialogFocus(hoja, abierto, cerrarEstable)

  useEffect(() => {
    if (!abierto) return
    // On html, not body: hidden on body makes it the scroll container and the sticky nav bars come loose.
    const page = document.documentElement
    const overflow = page.style.overflow
    page.style.overflow = 'hidden'
    return () => { page.style.overflow = overflow }
  }, [abierto])

  if (!abierto) return null

  if (pantallaCompleta) {
    return (
      <Portal>
        <div
          ref={hoja}
          role="dialog"
          aria-modal="true"
          aria-label={etiqueta}
          tabIndex={-1}
          style={{
            position: 'fixed', inset: 0, zIndex: Z_OVERLAY, display: 'flex', flexDirection: 'column',
            background: 'var(--bg)', color: 'var(--text)', outline: 'none', overscrollBehavior: 'contain',
          }}
        >
          {children}
        </div>
      </Portal>
    )
  }

  const soltar = () => {
    if (inicio.current != null && eje.current === 'vertical' && arrastre > UMBRAL_CIERRE_ARRASTRE) onCerrar()
    inicio.current = null
    eje.current = null
    setArrastre(0)
  }
  const mover = (x: number, y: number) => {
    if (inicio.current == null) return
    const dx = x - inicio.current.x
    const dy = y - inicio.current.y
    eje.current ??= ejeDelGesto(dx, dy)
    // Fijado al eje horizontal (una tabla que se desliza de lado), la hoja no se mueve ni se cierra en todo el gesto.
    if (eje.current === 'vertical') setArrastre(Math.max(0, dy))
  }

  return (
    <Portal>
      <div
        data-testid="bottom-sheet-fondo"
        aria-hidden="true"
        onClick={onCerrar}
        style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', zIndex: Z_OVERLAY_BACKDROP }}
      />
      <div
        ref={hoja}
        role="dialog"
        aria-modal="true"
        aria-label={etiqueta}
        tabIndex={-1}
        // Deslizar hacia abajo cierra, solo con la hoja arriba del todo: si tiene scroll, primero scrollea.
        // El gesto se fija al eje que domina primero: deslizar de lado (una tabla ancha) no arrastra la hoja.
        onTouchStart={e => {
          const t = e.touches[0]
          eje.current = null
          inicio.current = (hoja.current?.scrollTop ?? 0) <= 0 ? { x: t.clientX, y: t.clientY } : null
        }}
        onTouchMove={e => mover(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={soltar}
        onTouchCancel={() => { inicio.current = null; eje.current = null; setArrastre(0) }}
        style={{
          position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: Z_OVERLAY,
          maxWidth: '600px', margin: '0 auto', maxHeight: '88dvh', overflowY: 'auto',
          background: 'var(--bg-surface)', color: 'var(--text)',
          borderRadius: '20px 20px 0 0', padding: `12px ${RELLENO_LATERAL} ${RELLENO_INFERIOR}`,
          boxShadow: '0 -8px 24px rgba(0,0,0,0.12)', outline: 'none',
          transform: arrastre > 0 ? `translateY(${arrastre}px)` : undefined,
          transition: arrastre > 0 ? 'none' : 'transform 0.2s ease-out',
          overscrollBehavior: 'contain',
        }}
      >
        <div aria-hidden="true" style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto 12px' }} />
        {children}
        {pie != null && (
          // Pegado al fondo del área con scroll: se mete en el relleno inferior de la hoja (margen negativo) y lo repone
          // adentro, así el botón queda a la misma altura que sin scroll y el contenido pasa por debajo, no a través.
          <div style={{
            position: 'sticky', bottom: `calc(-1 * ${RELLENO_INFERIOR})`,
            margin: `0 calc(-1 * ${RELLENO_LATERAL}) calc(-1 * ${RELLENO_INFERIOR})`,
            padding: `12px ${RELLENO_LATERAL} ${RELLENO_INFERIOR}`,
            background: 'var(--bg-surface)', borderTop: '1px solid var(--border-md)',
          }}>
            {pie}
          </div>
        )}
      </div>
    </Portal>
  )
}
