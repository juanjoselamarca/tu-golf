'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { ArrowLeft } from '@/components/icons'
import { Portal, Z_OVERLAY } from '@/components/ui/Portal'
import { useDialogFocus } from '@/hooks/useDialogFocus'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  abierto: boolean
  onCerrar: () => void
  /** «Matches» o «Equipos». */
  titulo: string
  /** `data-testid` y base del id del título. */
  testId: string
  children: ReactNode
  /** Los botones del pie. */
  pie: ReactNode
}

export const NOTA_DE_LA_PROPUESTA: CSSProperties = {
  margin: 0, padding: '12px 14px', borderRadius: 12, background: 'var(--bg-surface)', border: '1px solid var(--border-md)',
  fontSize: FONT_SIZE.small, lineHeight: 1.45, color: 'var(--text-2)',
}

const BOTON: CSSProperties = {
  height: 48, borderRadius: 12, font: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600, cursor: 'pointer',
}

const BOTON_ICONO: CSSProperties = {
  width: 44, height: 44, display: 'grid', placeItems: 'center', background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', padding: 0,
}

/** «Cambiar»: lleva a ajustar a mano (la pestaña Grupos). */
export function BotonCambiar({ onClick, ocupado }: { onClick: () => void; ocupado: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={ocupado} style={{ ...BOTON, flex: 1, background: 'var(--bg-surface)', color: ocupado ? 'var(--text-2)' : 'var(--text)', border: '1px solid var(--border-md)', cursor: ocupado ? 'not-allowed' : 'pointer' }}>
      Cambiar
    </button>
  )
}

/** «Usar estos matches / equipos». Ocupado o sin poder usarse se ve apagado, como el pie del panel (`--panel-boton-apagado`). */
export function BotonUsar({ texto, onClick, ocupado, deshabilitado = false }: { texto: string; onClick: () => void; ocupado: boolean; deshabilitado?: boolean }) {
  const apagado = ocupado || deshabilitado
  return (
    <button type="button" onClick={onClick} disabled={apagado} aria-busy={ocupado || undefined} style={{
      ...BOTON, flex: 2, border: 'none', cursor: apagado ? 'not-allowed' : 'pointer',
      background: apagado ? 'var(--panel-boton-apagado)' : 'var(--brand)', color: apagado ? 'var(--text-2)' : '#1a1d24',
    }}>
      {ocupado ? 'Armando…' : texto}
    </button>
  )
}

/**
 * La cáscara de las propuestas del panel v4 (pantallas 7 y 12): pantalla completa sobre el panel, con la flecha que
 * vuelve sin cambiar nada, el cuerpo que scrollea y el pie con los botones. El fondo no scrollea debajo.
 */
export function PantallaDePropuesta({ abierto, onCerrar, titulo, testId, children, pie }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const cerrar = useRef(onCerrar)
  useEffect(() => { cerrar.current = onCerrar }, [onCerrar])
  useDialogFocus(ref, abierto, () => cerrar.current())

  useEffect(() => {
    if (!abierto) return
    // En html, no en body (como `BottomSheet`): el fondo no scrollea bajo la pantalla.
    const page = document.documentElement
    const overflow = page.style.overflow
    page.style.overflow = 'hidden'
    return () => { page.style.overflow = overflow }
  }, [abierto])

  if (!abierto) return null
  const idTitulo = `${testId}-titulo`

  return (
    <Portal>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        data-testid={testId}
        style={{
          position: 'fixed', inset: 0, zIndex: Z_OVERLAY, background: 'var(--bg)', color: 'var(--text)',
          display: 'flex', flexDirection: 'column', outline: 'none',
        }}
      >
        <header style={{ flex: 'none', height: 56, display: 'grid', gridTemplateColumns: '44px 1fr 44px', alignItems: 'center', padding: '0 6px', borderBottom: '1px solid var(--border)' }}>
          <button type="button" onClick={onCerrar} aria-label="Volver al panel" style={BOTON_ICONO}>
            <ArrowLeft aria-hidden="true" style={{ width: 24, height: 24 }} strokeWidth={2} />
          </button>
          <h1 id={idTitulo} style={{ margin: 0, textAlign: 'center', fontSize: FONT_SIZE.body, fontWeight: 600 }}>{titulo}</h1>
          <span />
        </header>

        <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: '16px 16px 24px' }}>
          <div style={{ maxWidth: 640, margin: '0 auto' }}>{children}</div>
        </div>

        <footer style={{
          flex: 'none', display: 'flex', gap: 10, padding: '12px 16px', paddingBottom: 'max(20px, env(safe-area-inset-bottom, 0px))',
          background: 'var(--bg-surface)', borderTop: '1px solid var(--border)', boxShadow: '0 -6px 16px rgba(26, 29, 36, 0.06)',
        }}>
          <div style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 640, margin: '0 auto' }}>{pie}</div>
        </footer>
      </div>
    </Portal>
  )
}
