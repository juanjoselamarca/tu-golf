'use client'

import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import type { TeeDelInvitado } from '@/components/torneo/SelectorTeeInvitado'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Portal } from '@/components/ui/Portal'
import { Plus, X } from '@/components/icons'
import { EnLaPestana, ProveedorDeTeesDelAlta, useContextoDelPanel } from '../hooks/contextoDelPanel'
import { AgregarVarios } from './AgregarVarios'
import { ID_TITULO_INSCRITOS } from './ids'
import { InscribirPlayerForm } from './InscribirPlayerForm'
import { TraerInscritos } from './TraerInscritos'
import { FONT_SIZE } from '@/lib/font-size'

/** «+ Agregar jugador» al pie de la pestaña Inscritos (diseño v26 · 2): abre la hoja. */
export function BotonAgregarJugador({ onAbrir }: { onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      style={{
        width: '100%', minHeight: 56, marginTop: 20, borderRadius: 14, border: '1.5px solid var(--brand)',
        background: 'transparent', color: 'var(--brand-on-bg)', fontSize: FONT_SIZE.h2, fontWeight: 700, cursor: 'pointer',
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
 * cambiar cómo se inscribe. `campoEquipo` va dentro del formulario, antes del botón. En un torneo sin inscritos, la lista
 * para pegar se dibuja además en la pestaña (`huecoDeLaLista`): es el mismo lote, así que abrir la hoja no pierde nada.
 */
export function AgregarJugadorSheet({ abierto, onCerrar, campoEquipo, ...form }: Omit<ComponentProps<typeof InscribirPlayerForm>, 'teeDelInvitado'> & {
  /** Soltar el tee tocado (null) deja el heredado. */
  teeDelInvitado: Omit<TeeDelInvitado, 'onTee'> & { onTee: (teeId: string | null) => void }
  abierto: boolean
  onCerrar: () => void
  campoEquipo?: ReactNode
}) {
  const panel = useContextoDelPanel()
  const hueco = abierto ? null : panel?.huecoDeLaLista ?? null
  // El tee tocado en «A mano» era de ese invitado, no de toda la lista.
  const enLista = hueco != null || (abierto && form.mode === 'batch')
  const { onTee } = form.teeDelInvitado
  useEffect(() => { if (enLista) onTee(null) }, [enLista, onTee])
  const pendiente = form.lote.agregando || (form.lote.resultado?.fallidas.length ?? 0) > 0
  const setListaPendiente = panel?.setListaPendiente
  useEffect(() => { setListaPendiente?.(pendiente) }, [pendiente, setListaPendiente])

  // Al cerrar, el foco vuelve al botón que abrió la hoja, al final de la lista. Si entró un lote, lo que sigue
  // (armar los grupos) está arriba: se sube al título. Con 100 inscritos serían varias pantallas a mano.
  const resultado = form.lote.resultado
  const visto = useRef(resultado)
  useEffect(() => {
    if (abierto || visto.current === resultado) return
    visto.current = resultado
    if (resultado && resultado.added > 0) {
      const titulo = document.getElementById(ID_TITULO_INSCRITOS)
      titulo?.scrollIntoView?.({ block: 'center' })
      // La caja de la lista desaparece con su botón: el foco pasa al título, que dice cuántos hay.
      if (document.activeElement === document.body) titulo?.focus({ preventScroll: true })
    }
  }, [abierto, resultado])

  const { courseTees, teeId } = form.teeDelInvitado
  return (
    <ProveedorDeTeesDelAlta value={{ courseTees, teeId }}>
    {hueco && (
      <Portal destino={hueco}><EnLaPestana.Provider value>
        <AgregarVarios lote={form.lote} onInscribirBatch={form.onInscribirBatch} hcpCalcMode={form.hcpCalcMode} campoEquipo={campoEquipo} />
      </EnLaPestana.Provider></Portal>
    )}
    {hueco && panel?.huecoDeTraer && (
      <Portal destino={panel.huecoDeTraer}><EnLaPestana.Provider value>
        <TraerInscritos lote={form.lote} />
      </EnLaPestana.Provider></Portal>
    )}
    <BottomSheet abierto={abierto} onCerrar={onCerrar} etiqueta="Agregar jugador">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ fontSize: FONT_SIZE.h2, fontWeight: 700, margin: 0, color: 'var(--text)' }}>Agregar jugador</h2>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" style={{ width: 44, height: 44, display: 'grid', placeItems: 'center', background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', marginRight: -10 }}>
          <X size={22} />
        </button>
      </div>
      <InscribirPlayerForm {...form} campoEquipo={campoEquipo} />
    </BottomSheet>
    </ProveedorDeTeesDelAlta>
  )
}
