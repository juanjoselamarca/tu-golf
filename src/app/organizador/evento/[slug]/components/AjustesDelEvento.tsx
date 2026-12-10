'use client'

// «Editar evento» en el panel del evento (Juanjo 9-dic, «casa única»): el nombre, el orden de la portada y separar los
// dos torneos, que antes vivían plegados en el panel de cada torneo. Mismo hook y misma API del vínculo
// (`useTorneoDosFormatos` → /api/torneos/[slug]/dos-formatos); tras cada cambio se relee la página.

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/ConfirmModal'
import { NOMBRE_EVENTO_MAX, nombreDelEventoValido } from '@/golf/torneo/dos-formatos'
import { VOLVER_A_MIS_TORNEOS } from '@/golf/torneo/entrada-del-evento'
import { useTorneoDosFormatos } from '@/app/organizador/[slug]/jugadores/hooks/useTorneoDosFormatos'

const texto = { margin: '4px 0 0', fontSize: 14, color: 'var(--text-2)', lineHeight: 1.45 } as const

export function AjustesDelEvento({ slugDelPrimero, nombre }: { slugDelPrimero: string; nombre: string }) {
  const router = useRouter()
  const dos = useTorneoDosFormatos(slugDelPrimero)
  const id = useId()
  const [nombreNuevo, setNombreNuevo] = useState<string | null>(null)
  const [confirmarSeparar, setConfirmarSeparar] = useState(false)

  return (
    <details className="mt-6" data-testid="ajustes-del-evento">
      <summary
        className="plegable-summary"
        style={{ minHeight: 48, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: 'var(--text-2)', fontSize: 15, fontWeight: 600 }}
      >
        Editar evento
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <section className="mt-2 rounded-2xl border p-4" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}>
        {nombreNuevo !== null ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (dos.guardando || !nombreDelEventoValido(nombreNuevo)) return
              if (await dos.renombrar(nombreNuevo)) {
                setNombreNuevo(null)
                router.refresh()
              }
            }}
          >
            <label htmlFor={id} style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-2)', marginBottom: 4 }}>Nombre del evento</label>
            <input
              id={id}
              value={nombreNuevo}
              maxLength={NOMBRE_EVENTO_MAX}
              onChange={(e) => setNombreNuevo(e.target.value)}
              autoFocus
              enterKeyHint="done"
              className="w-full rounded-xl border px-3"
              style={{ minHeight: 48, fontSize: 16, background: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }}
            />
            <p style={texto}>El link de la portada no cambia.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="submit" variant="commit" loading={dos.guardando} disabled={!nombreDelEventoValido(nombreNuevo)}>Guardar nombre</Button>
              <Button type="button" variant="ghost" disabled={dos.guardando} onClick={() => { dos.limpiarError(); setNombreNuevo(null) }}>Cancelar</Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <Button variant="nav" fullWidth disabled={dos.cargando || dos.guardando} onClick={() => { dos.limpiarError(); setNombreNuevo(nombre) }}>
              Cambiar nombre
            </Button>
            <Button
              variant="nav"
              fullWidth
              loading={dos.guardando}
              disabled={dos.cargando || !dos.vinculo}
              onClick={async () => { if (await dos.invertirOrden()) router.refresh() }}
            >
              Invertir el orden (torneo 2 arriba)
            </Button>
            <Button variant="ghost" fullWidth disabled={dos.cargando || dos.guardando || !dos.vinculo} onClick={() => setConfirmarSeparar(true)}>
              Separar los torneos
            </Button>
          </div>
        )}
        {dos.errorDeCarga && <p role="alert" style={{ ...texto, color: 'var(--status-closed-fg)' }}>No pudimos cargar el evento. Revisa tu conexión.</p>}
        {dos.error && <p role="alert" style={{ ...texto, color: 'var(--status-closed-fg)' }}>{dos.error}</p>}
      </section>
      <ConfirmModal
        isOpen={confirmarSeparar}
        title="¿Separar los torneos?"
        description="El evento y su portada dejan de existir y el link ya no abre. Cada torneo sigue igual, con sus inscritos y resultados."
        confirmText="Separar"
        cancelText="Cancelar"
        variant="warning"
        onCancel={() => setConfirmarSeparar(false)}
        onConfirm={async () => {
          setConfirmarSeparar(false)
          if (await dos.desvincular()) router.push(VOLVER_A_MIS_TORNEOS.href)
        }}
      />
    </details>
  )
}
