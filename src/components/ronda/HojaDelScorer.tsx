'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Portal, Z_OVERLAY } from '@/components/ui/Portal'
import { TAP_COOLDOWN_MS } from '@/hooks/useTapGuard'

interface HojaDelScorerProps {
  /** La pregunta o el título de la hoja. */
  titulo: string
  /** Texto bajo el título (opcional). */
  detalle?: string
  /** Tocar fuera o Escape: la misma salida que el botón de cancelar de la hoja. */
  onCerrar: () => void
  /** `data-testid` del fondo, para los tests que tocan fuera. */
  fondoTestId?: string
  /**
   * Cabecera de hoja de revisión (panel del organizador): título y detalle a la izquierda y una X de 44 px para cerrar
   * (la misma salida que tocar fuera). Por defecto, la cabecera centrada de las preguntas del scorer.
   */
  conCerrar?: boolean
  children: ReactNode
}

/** Más que el intervalo de un doble toque y menos de lo que tarda alguien en leer la pregunta. */
export const MS_ANTES_DE_ARMAR = TAP_COOLDOWN_MS

/**
 * Hoja de los scorers: aparece abajo, al alcance del pulgar, sin animación de entrada (en cancha la hoja que
 * se desliza se siente lenta). Fuente única del contenedor para las decisiones que se toman en medio de la
 * ronda: finalizar, retirar a un jugador de la Timba y compartir la ronda.
 *
 * Ni los botones ni el fondo reciben toques durante los primeros 400 ms: el segundo toque de un doble toque
 * caía en lo que hubiera bajo el dedo (cerraba la ronda, el "Sí" de compartir abría la hoja del teléfono, o el
 * fondo la cerraba apenas abierta). El foco entra a la hoja y vuelve a donde estaba al cerrarla.
 */
export function HojaDelScorer({ titulo, detalle, onCerrar, fondoTestId, conCerrar = false, children }: HojaDelScorerProps) {
  const tituloId = useId()
  const dialogoRef = useRef<HTMLDivElement>(null)
  const [armada, setArmada] = useState(false)
  // Se captura al renderizar, antes de que un hijo tome el foco en su efecto (los efectos de los hijos
  // corren antes que los de la hoja).
  const [focoPrevio] = useState(() => (typeof document === 'undefined' ? null : document.activeElement))

  useEffect(() => {
    const t = setTimeout(() => setArmada(true), MS_ANTES_DE_ARMAR)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (!dialogoRef.current?.contains(document.activeElement)) dialogoRef.current?.focus()
    return () => { if (focoPrevio instanceof HTMLElement && focoPrevio.isConnected) focoPrevio.focus() }
  }, [focoPrevio])

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar() }
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [onCerrar])

  return (
    <Portal>
      <div
        data-testid={fondoTestId}
        onClick={armada ? onCerrar : undefined}
        style={{
          position: 'fixed', inset: 0, zIndex: Z_OVERLAY,
          background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        }}
      >
        <div
          ref={dialogoRef}
          role="dialog"
          tabIndex={-1}
          aria-modal="true"
          aria-labelledby={tituloId}
          onClick={(e) => e.stopPropagation()}
          style={{
            background: 'var(--bg-surface)', borderTop: '1px solid var(--border)',
            borderRadius: '16px 16px 0 0', width: '100%', maxWidth: '480px',
            padding: '24px 16px', paddingBottom: 'calc(16px + env(safe-area-inset-bottom))',
            display: 'flex', flexDirection: 'column', gap: '10px', outline: 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <div id={tituloId} style={{ flex: 1, fontSize: '18px', fontWeight: 700, color: 'var(--text)', textAlign: conCerrar ? 'left' : 'center', lineHeight: 1.3 }}>
              {titulo}
            </div>
            {conCerrar && (
              <button
                type="button"
                aria-label="Cerrar"
                onClick={armada ? onCerrar : undefined}
                style={{
                  width: '44px', height: '44px', flexShrink: 0, margin: '-10px -10px -10px 0',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'transparent', border: 'none', color: 'var(--text)', cursor: 'pointer',
                  touchAction: 'manipulation',
                }}
              >
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" style={{ display: 'block' }}>
                  <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </div>
          {detalle && (
            <p style={{ margin: '-4px 0 8px', fontSize: '15px', lineHeight: 1.45, color: 'var(--text-2)', textAlign: conCerrar ? 'left' : 'center' }}>
              {detalle}
            </p>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', pointerEvents: armada ? 'auto' : 'none' }}>
            {children}
          </div>
        </div>
      </div>
    </Portal>
  )
}

/** Botón de pie de hoja: 52 px de alto, ancho completo. `principal` es el dorado de confirmar. */
export const estiloBotonDeHoja = (principal: boolean) => ({
  minHeight: '52px', borderRadius: '12px',
  border: principal ? 'none' : '1px solid var(--border)',
  background: principal ? 'var(--brand-on-bg)' : 'transparent',
  color: principal ? 'var(--on-brand-on-bg)' : 'var(--text)',
  fontSize: '16px', fontWeight: principal ? 600 : 500,
  cursor: 'pointer', touchAction: 'manipulation' as const,
})
