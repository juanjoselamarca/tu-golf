'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Portal, Z_OVERLAY, Z_OVERLAY_BACKDROP } from '@/components/ui/Portal'
import { Share2, MessageCircle, LinkIcon, MoreVertical, X } from '@/components/icons'
import type { SharePayload } from '@/golf/share/types'
import { useShare, supportsNativeShare } from './useShare'
import { useDialogFocus } from '@/hooks/useDialogFocus'

interface ShareSheetProps {
  open: boolean
  onClose: () => void
  /** Payload único (fuente de verdad de qué se comparte). */
  payload: SharePayload
  /** Notifica una copia exitosa (el caller muestra el toast "Copiado" y cierra). */
  onCopied?: () => void
  /** Reemplaza la vista previa de `payload.image` (el resultado de una ronda deja elegir entre dos imágenes). */
  vitrina?: ReactNode
  /** La imagen aún se está generando: el botón principal espera, el link ya se puede mandar. */
  preparando?: boolean
}

/**
 * ShareSheet "Vitrina" (variante A aprobada en design-shotgun 2026-06-28).
 * Decisión: `docs/design-decisions/2026-06-28-sharesheet-vitrina.md`.
 *
 * Bottom-sheet con los tokens del tema (desde el 10-dic sigue claro/oscuro: en claro salía oscura y chocaba con la
 * página, Juanjo): la tarjeta PNG es el héroe con marco hairline dorado, y debajo un
 * stack de botones que mapea la jerarquía DESIGN.md §5 (commit → nav → ghost).
 *
 * Cada botón = una acción explícita sobre los canónicos (un concepto, una fuente):
 *   - "Compartir imagen" → cascada completa `useShare.share` (con imagen).
 *   - "WhatsApp"         → `useShare.whatsapp` (wa.me, formato en golf/share).
 *   - "Copiar link"      → `useShare.copyLink` (lib/clipboard) + toast.
 *   - "Más opciones"     → `useShare.native` (navigator.share), solo si existe.
 *
 * Patrón modal tomado de `TournamentBottomSheet` (backdrop, escape, foco).
 */
export function ShareSheet({ open, onClose, payload, onCopied, vitrina, preparando = false }: ShareSheetProps) {
  const { share, whatsapp, copyLink, native, isSharing } = useShare()
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  // Preview PNG → objectURL (revocado al cerrar / cambiar imagen).
  useEffect(() => {
    if (!open || !payload.image) {
      setImageUrl(null)
      return
    }
    const url = URL.createObjectURL(payload.image.blob)
    setImageUrl(url)
    return () => URL.revokeObjectURL(url)
    // Dependemos del blob (no del objeto `image`) para no revocar/recrear el
    // objectURL si el caller pasa un `payload` no memoizado.
  }, [open, payload.image?.blob])

  // Escape, foco al abrir/cerrar y focus-trap: fuente única `useDialogFocus`.
  useDialogFocus(dialogRef, open, onClose)

  if (!open) return null

  const canNativeShare = supportsNativeShare()

  // Copia la url + notifica (toast "Copiado" + cierre, vía el caller).
  async function handleCopy() {
    const ok = await copyLink(payload.url)
    if (ok) onCopied?.()
  }

  // Botón primario: corre la cascada y REACCIONA a su resultado (no falla en
  // silencio). aborted = usuario canceló (no-op); degradó a portapapeles =
  // toast "Copiado"; cualquier otro éxito = cierra. Fallo total = deja el sheet
  // abierto para reintentar.
  async function handlePrimaryShare() {
    const res = await share(payload)
    if (res.method === 'aborted') return
    if (res.ok && res.method === 'clipboard') {
      onCopied?.()
      return
    }
    if (res.ok) onClose()
  }

  // WhatsApp explícito: si el popup se bloquea, NO queda muerto — cae a copiar
  // el link con feedback (mismo espíritu que la cascada).
  function handleWhatsapp() {
    if (whatsapp(payload)) {
      onClose()
      return
    }
    void handleCopy()
  }

  // "Más opciones": compartir nativo texto+url; cierra si tuvo éxito.
  async function handleNative() {
    const res = await native(payload)
    if (res.ok) onClose()
  }

  return (
    <Portal>
      {/* Backdrop */}
      <div
        data-testid="share-sheet-backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        style={{ zIndex: Z_OVERLAY_BACKDROP }}
      />

      {/* Sheet: sigue el tema de la app (Juanjo 10-dic-2026: en claro se veía oscura, ajena al resto). */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Compartir"
        tabIndex={-1}
        className="fixed inset-x-0 bottom-0 mx-auto max-h-[100dvh] w-full max-w-md overflow-y-auto
                   rounded-t-[26px] px-5 pb-sheet-safe pt-3.5 outline-none
                   animate-[slideUp_260ms_ease-out]"
        style={{
          zIndex: Z_OVERLAY,
          background: 'var(--bg)',
          borderTop: '1px solid var(--border-md)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        {/* Cerrar (X) — accesible; el mockup cierra por backdrop/escape, esto suma a11y */}
        <button
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full
                     transition-colors hover:bg-[var(--surface-soft)] focus-visible:outline-none
                     focus-visible:ring-2 focus-visible:ring-[var(--brand-on-bg)]"
          style={{ color: 'var(--text-2)' }}
        >
          <X className="h-5 w-5" />
        </button>

        {/* Grab handle */}
        <div
          aria-hidden
          className="mx-auto mb-4 h-1 w-9 rounded-full"
          style={{ background: 'rgba(196,153,42,0.4)' }}
        />

        {/* Título */}
        <h2
          className="mb-4 text-center font-display text-xl"
          style={{ color: 'var(--text)' }}
        >
          Compartir
        </h2>

        {/* Vitrina: la tarjeta PNG como héroe con marco hairline dorado */}
        {vitrina ?? (imageUrl && (
          <div
            className="mx-auto mb-5 w-full max-w-[260px] overflow-hidden rounded-2xl"
            style={{
              border: '1px solid rgba(196,153,42,0.55)',
              boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt="Vista previa de la tarjeta para compartir" className="block w-full" />
          </div>
        ))}

        {/* Stack de acciones (jerarquía DESIGN.md §5) */}
        <div className="space-y-2.5">
          <Button
            variant="commit"
            fullWidth
            loading={isSharing || preparando}
            leftIcon={<Share2 className="h-5 w-5" />}
            onClick={() => void handlePrimaryShare()}
          >
            {/* "Compartir imagen" solo cuando hay imagen; si no, es un share de
                link (modelo Strava) y "imagen" sería copy engañoso. */}
            {payload.image || preparando ? 'Compartir imagen' : 'Compartir'}
          </Button>

          <Button
            variant="nav"
            fullWidth
            leftIcon={<MessageCircle className="h-5 w-5" />}
            onClick={handleWhatsapp}
          >
            WhatsApp
          </Button>

          <Button
            variant="nav"
            fullWidth
            leftIcon={<LinkIcon className="h-5 w-5" />}
            onClick={() => void handleCopy()}
          >
            Copiar link
          </Button>

          {canNativeShare && (
            <Button
              variant="ghost"
              fullWidth
              leftIcon={<MoreVertical className="h-5 w-5" />}
              onClick={() => void handleNative()}
            >
              Más opciones
            </Button>
          )}
        </div>
      </div>
    </Portal>
  )
}
