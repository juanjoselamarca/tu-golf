'use client'

import type { ComponentProps, ReactNode } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Plus, X } from '@/components/icons'
import { InscribirPlayerForm } from './InscribirPlayerForm'

/** «+ Agregar jugador» al pie de la pestaña Inscritos (diseño v26 · 2): abre la hoja. */
export function BotonAgregarJugador({ onAbrir }: { onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      style={{
        width: '100%', minHeight: 56, marginTop: 20, borderRadius: 14, border: '1.5px solid var(--brand)',
        background: 'transparent', color: 'var(--brand-on-bg)', fontSize: 18, fontWeight: 700, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
      }}
    >
      <Plus size={22} aria-hidden />
      Agregar jugador
    </button>
  )
}

/**
 * Hoja «Agregar jugador» (diseño v26 · 3): envuelve el formulario de alta (con cuenta, sin cuenta o varios) sin
 * cambiar cómo se inscribe. `campoEquipo` va dentro del formulario, antes del botón.
 */
export function AgregarJugadorSheet({ abierto, onCerrar, campoEquipo, ...form }: ComponentProps<typeof InscribirPlayerForm> & {
  abierto: boolean
  onCerrar: () => void
  campoEquipo?: ReactNode
}) {
  return (
    <BottomSheet abierto={abierto} onCerrar={onCerrar} etiqueta="Agregar jugador">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0, color: 'var(--text)' }}>Agregar jugador</h2>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" style={{ width: 44, height: 44, display: 'grid', placeItems: 'center', background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', marginRight: -10 }}>
          <X size={22} />
        </button>
      </div>
      <InscribirPlayerForm {...form} campoEquipo={campoEquipo} />
    </BottomSheet>
  )
}
