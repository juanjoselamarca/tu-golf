import { useState, useCallback, useRef } from 'react'
import type { CampoDelModal } from '@/components/ConfirmModal'

export interface ConfirmOptions {
  title: string
  description: string
  confirmText?: string
  cancelText?: string
  variant?: 'danger' | 'warning'
  /** See `ConfirmModalProps.confirmPhrase`. */
  confirmPhrase?: string
  /** See `ConfirmModalProps.campo`; usar con `pedirTexto`. */
  campo?: CampoDelModal
}

/**
 * Hook para usar ConfirmModal de forma imperativa (reemplaza `window.confirm`).
 *
 * Uso:
 *   const { confirm, modalProps } = useConfirmModal()
 *   const ok = await confirm({ title: '...', description: '...' })
 *   if (!ok) return
 *   // ... acción
 *   <ConfirmModal {...modalProps} />
 */
export function useConfirmModal() {
  const [isOpen, setIsOpen] = useState(false)
  const [options, setOptions] = useState<ConfirmOptions>({
    title: '',
    description: '',
  })
  // Recibe lo escrito al confirmar (undefined sin campo) o null al cancelar.
  const resolveRef = useRef<((texto: string | undefined | null) => void) | null>(null)

  const abrir = useCallback((opts: ConfirmOptions) => {
    setOptions(opts)
    setIsOpen(true)
    return new Promise<string | undefined | null>((resolve) => {
      resolveRef.current = resolve
    })
  }, [])

  const confirm = useCallback(
    async (opts: ConfirmOptions): Promise<boolean> => (await abrir({ ...opts, campo: undefined })) !== null,
    [abrir],
  )

  /** Como `confirm`, con un campo de texto: devuelve lo escrito ('' si nada) o null si canceló. */
  const pedirTexto = useCallback(
    async (opts: ConfirmOptions & { campo: CampoDelModal }): Promise<string | null> => {
      const texto = await abrir(opts)
      return texto === null ? null : (texto ?? '')
    },
    [abrir],
  )

  const onConfirm = useCallback((texto?: string) => {
    setIsOpen(false)
    resolveRef.current?.(texto)
    resolveRef.current = null
  }, [])

  const onCancel = useCallback(() => {
    setIsOpen(false)
    resolveRef.current?.(null)
    resolveRef.current = null
  }, [])

  return {
    confirm,
    pedirTexto,
    modalProps: {
      isOpen,
      onConfirm,
      onCancel,
      ...options,
    },
  }
}
