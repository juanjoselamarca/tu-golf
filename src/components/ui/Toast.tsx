'use client'

import { useEffect, useRef, useState } from 'react'

export type ToastType = 'error' | 'success' | 'warning' | 'info'

export interface ToastProps {
  type:      ToastType
  title:     string
  message?:  string
  onClose:   () => void
  duration?: number // ms, 0 = no auto-close, default 5000
  /** false = sin «×» (el aviso no recibe ningún toque): sobre un modal abierto, ver `ToastContainer`. */
  cerrable?: boolean
}

const CFG: Record<ToastType, { bg: string; border: string; icon: string; iconColor: string }> = {
  error:   { bg: 'var(--status-closed-bg)',  border: 'var(--status-closed-fg)', icon: '✕', iconColor: 'var(--status-closed-fg)' },
  success: { bg: 'var(--status-live-bg)',    border: 'var(--status-live-fg)',   icon: '✓', iconColor: 'var(--status-live-fg)' },
  warning: { bg: 'var(--status-open-bg)',    border: 'var(--status-open-fg)',   icon: '⚠', iconColor: 'var(--status-open-fg)' },
  info:    { bg: 'var(--status-draft-bg)',   border: 'var(--status-draft-fg)',  icon: 'ℹ', iconColor: 'var(--status-draft-fg)' },
}

export function Toast({ type, title, message, onClose, duration = 5000, cerrable = true }: ToastProps) {
  const [visible, setVisible] = useState(false)
  const cfg = CFG[type]

  // El contenedor pasa un `onClose` nuevo en cada render: si el temporizador dependiera de él, cada aviso nuevo
  // reiniciaba el tiempo de los que ya estaban y se apilaban (ensayo LB Open, 7-dic). Se lee el último desde un ref.
  const cerrar = useRef(onClose)
  useEffect(() => { cerrar.current = onClose }, [onClose])

  useEffect(() => {
    // Trigger slide-in
    const t1 = setTimeout(() => setVisible(true), 10)

    if (duration > 0) {
      const t2 = setTimeout(() => {
        setVisible(false)
        setTimeout(() => cerrar.current(), 300)
      }, duration)
      return () => { clearTimeout(t1); clearTimeout(t2) }
    }
    return () => clearTimeout(t1)
  }, [duration])

  const handleClose = () => {
    setVisible(false)
    setTimeout(() => cerrar.current(), 300)
  }

  return (
    <>
      <style>{`
        @keyframes toast-shrink {
          from { width: 100%; }
          to   { width: 0%;   }
        }
      `}</style>
      <div
        role="alert"
        style={{
          // El color del estado es translúcido: sobre una superficie opaca, para que lo de abajo (la barra de acciones,
          // la hoja) no se transparente bajo el texto (revisión visual 390 px, 07-dic).
          background:           `linear-gradient(${cfg.bg}, ${cfg.bg}), var(--bg-surface)`,
          border:               `1px solid ${cfg.border}`,
          borderRadius:         '12px',
          backdropFilter:       'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          padding:              '16px 20px',
          maxWidth:             '380px',
          width:                '100%',
          position:             'relative',
          overflow:             'hidden',
          boxShadow:            'var(--shadow-lg)',
          transform:            visible ? 'translateY(0)' : 'translateY(20px)',
          opacity:              visible ? 1 : 0,
          transition:           'transform 300ms ease, opacity 300ms ease',
          marginBottom:         '8px',
          // El aviso no se traga toques: lo que está debajo (un campo de la hoja) sigue tocable. Solo el «×» los recibe.
          pointerEvents:        'none',
        }}
      >
        {/* Body */}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
          {/* Icon */}
          <span style={{ fontSize: '15px', color: cfg.iconColor, flexShrink: 0, fontWeight: 700, lineHeight: '20px' }}>
            {cfg.icon}
          </span>

          {/* Text */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: 'var(--text)', fontSize: '14px', fontWeight: 600, lineHeight: 1.3, marginBottom: message ? '4px' : 0 }}>
              {title}
            </div>
            {message && (
              <div style={{ color: 'var(--text-2)', fontSize: '13px', lineHeight: 1.4 }}>
                {message}
              </div>
            )}
          </div>

          {/* Close (sin él sobre un modal abierto: no puede caer sobre el cierre de la hoja) */}
          {cerrable && <button
            onClick={handleClose}
            aria-label="Cerrar"
            style={{
              background: 'none',
              border:     'none',
              color:      'var(--text-3)',
              cursor:     'pointer',
              fontSize:   '18px',
              // 44 px de blanco táctil sin agrandar el aviso: el margen negativo lo come el relleno de la caja.
              width:      44,
              height:     44,
              margin:     '-12px -16px -12px 0',
              display:    'grid',
              placeItems: 'center',
              padding:    0,
              pointerEvents: 'auto',
              flexShrink: 0,
              lineHeight:  1,
              transition:  'color 150ms',
            }}
            onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.color = 'var(--text)')}
            onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.color = 'var(--text-3)')}
          >
            ×
          </button>}
        </div>

        {/* Progress bar */}
        {duration > 0 && (
          <div
            style={{
              position:   'absolute',
              bottom:     0,
              left:       0,
              height:     '3px',
              background: cfg.border,
              opacity:    0.55,
              animation:  `toast-shrink ${duration}ms linear forwards`,
            }}
          />
        )}
      </div>
    </>
  )
}
