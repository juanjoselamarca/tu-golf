'use client'

import { useEffect, useRef, useState } from 'react'
import { Portal } from '@/components/ui/Portal'
import { Input } from '@/components/ui/Input'

export interface ConfirmModalProps {
  isOpen: boolean
  /** Con `campo`, recibe lo escrito (sin espacios a los lados; vacío si no escribió nada). */
  onConfirm: (texto?: string) => void
  onCancel: () => void
  title: string
  description: string
  confirmText?: string
  cancelText?: string
  variant?: 'danger' | 'warning'
  /** Confirm stays disabled until the user types it (case, accents and extra spaces aside). */
  confirmPhrase?: string
  /** Campo de texto opcional (p. ej. el motivo de un DQ): reemplaza el `window.prompt` del navegador. */
  campo?: CampoDelModal
}

export interface CampoDelModal {
  etiqueta: string
  maxLength?: number
}

// iOS smart punctuation (curly quotes, -- to a dash, ... to an ellipsis); a name saved without it must still match.
const normalizePhrase = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019\u00b4`]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2014/g, '--').replace(/\u2026/g, '...').replace(/\s+/g, ' ').trim().toLowerCase()

export function confirmPhraseMatches(typed: string, phrase: string): boolean {
  const target = normalizePhrase(phrase)
  return target !== '' && normalizePhrase(typed) === target
}

/**
 * Modal de confirmación branded — reemplaza los `window.confirm()` nativos que
 * no se pueden estilizar y rompen la experiencia premium en mobile (390px).
 *
 * Dos variantes:
 *  - `danger` (default): botón rojo, para acciones destructivas (eliminar, DQ).
 *  - `warning`: botón dorado, para acciones irreversibles no destructivas (iniciar, cerrar).
 *
 * Usa design tokens del proyecto (--brand, --bg-surface, --text, --border, etc.)
 * para funcionar correctamente en light y dark mode.
 */
export function ConfirmModal(props: ConfirmModalProps) {
  return props.isOpen ? <OpenConfirmModal {...props} /> : null
}

// Mounted only while open, so the typed phrase starts empty every time.
function OpenConfirmModal({
  onConfirm,
  onCancel,
  title,
  description,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  variant = 'danger',
  confirmPhrase,
  campo,
}: ConfirmModalProps) {
  const confirmRef = useRef<HTMLButtonElement>(null)
  const phraseRef = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const [texto, setTexto] = useState('')
  const confirmar = () => onConfirm(campo ? texto.trim() : undefined)
  const canConfirm = confirmPhrase === undefined || confirmPhraseMatches(typed, confirmPhrase)

  // On open, focus the phrase if there is one, otherwise the confirm button
  useEffect(() => {
    ;(phraseRef.current ?? confirmRef.current)?.focus()
  }, [])

  // Cerrar con Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onCancel])

  const isDanger = variant === 'danger'

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
        }}
      >
        {/* Backdrop */}
        <div
          onClick={onCancel}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(4px)',
            WebkitBackdropFilter: 'blur(4px)',
          }}
        />

        {/* Card */}
        <div
          style={{
            position: 'relative',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '16px',
            padding: '28px 24px 24px',
            maxWidth: '400px',
            width: '100%',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.4)',
          }}
        >
          {/* Warning icon */}
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              background: isDanger
                ? 'rgba(220, 38, 38, 0.12)'
                : 'rgba(196, 153, 42, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke={isDanger ? '#dc2626' : 'var(--brand-on-bg)'}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>

          {/* Title */}
          <h3
            id="confirm-modal-title"
            style={{
              fontFamily: '"Playfair Display", serif',
              fontSize: '18px',
              fontWeight: 700,
              color: 'var(--text)',
              textAlign: 'center',
              margin: '0 0 8px',
            }}
          >
            {title}
          </h3>

          {/* Description */}
          <p
            style={{
              fontSize: '14px',
              lineHeight: '1.5',
              color: 'var(--text-2)',
              textAlign: 'center',
              margin: '0 0 24px',
            }}
          >
            {description}
          </p>

          {confirmPhrase !== undefined && (
            <label style={{ display: 'block', margin: '-8px 0 20px', fontSize: '14px', color: 'var(--text-2)' }}>
              <span style={{ display: 'block', marginBottom: '8px' }}>
                Escribe <strong style={{ color: 'var(--text)' }}>{confirmPhrase}</strong> para confirmar
              </span>
              <Input
                ref={phraseRef}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canConfirm) confirmar()
                }}
                enterKeyHint="done"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </label>
          )}

          {campo && (
            <label style={{ display: 'block', margin: '-8px 0 20px', fontSize: '14px', color: 'var(--text-2)' }}>
              <span style={{ display: 'block', marginBottom: '8px' }}>{campo.etiqueta}</span>
              <Input
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                // Enter no confirma: lo que se confirma aquí no siempre tiene deshacer (un DQ). Cierra el teclado.
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
                }}
                maxLength={campo.maxLength}
                enterKeyHint="done"
              />
            </label>
          )}

          {/* Actions */}
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={onCancel}
              style={{
                flex: 1,
                padding: '12px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                background: 'transparent',
                color: 'var(--text-2)',
                fontSize: '14px',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'background 150ms',
              }}
            >
              {cancelText}
            </button>
            <button
              ref={confirmRef}
              onClick={confirmar}
              disabled={!canConfirm}
              style={{
                flex: 1,
                padding: '12px',
                borderRadius: '10px',
                border: 'none',
                background: isDanger ? '#dc2626' : 'var(--brand)',
                color: isDanger ? '#ffffff' : 'var(--brand-dark)',
                fontSize: '14px',
                fontWeight: 600,
                cursor: canConfirm ? 'pointer' : 'not-allowed',
                opacity: canConfirm ? 1 : 0.5,
                transition: 'filter 150ms',
              }}
              onMouseEnter={(e) => {
                ;(e.currentTarget as HTMLButtonElement).style.filter =
                  'brightness(1.1)'
              }}
              onMouseLeave={(e) => {
                ;(e.currentTarget as HTMLButtonElement).style.filter =
                  'brightness(1)'
              }}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  )
}
