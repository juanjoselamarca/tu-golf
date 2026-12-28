'use client'

// «Editar evento» en el panel del evento (Juanjo 9-dic, «casa única»): el nombre, el orden de la portada y separar los
// dos torneos, que antes vivían plegados en el panel de cada torneo. Mismo hook y misma API del vínculo
// (`useTorneoDosFormatos` → /api/torneos/[slug]/dos-formatos); tras cada cambio se relee la página.

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/ConfirmModal'
import { TITULO_UNIR_EN_EVENTO } from '@/golf/torneo/entrada-del-evento'
import { NOMBRE_EVENTO_MAX, nombreDelEventoValido } from '@/golf/torneo/dos-formatos'
import { VOLVER_A_MIS_TORNEOS } from '@/golf/torneo/entrada-del-evento'
import { useTorneoDosFormatos } from '@/app/organizador/[slug]/jugadores/hooks/useTorneoDosFormatos'
import { useTapGuard } from '@/hooks/useTapGuard'
import { FONT_SIZE } from '@/lib/font-size'

const texto = { margin: '4px 0 0', fontSize: FONT_SIZE.small, color: 'var(--text-2)', lineHeight: 1.45 } as const

interface Props {
  slugDelPrimero: string
  nombre: string
  /** Los dos torneos sin empezar: con uno en juego no se separan (el servidor tampoco lo deja, 409 `ya_empezo`). */
  separable: boolean
}

export function AjustesDelEvento({ slugDelPrimero, nombre, separable }: Props) {
  const router = useRouter()
  const dos = useTorneoDosFormatos(slugDelPrimero)
  // A second tap would swap the order back.
  const tapGuard = useTapGuard()
  const id = useId()
  const [nombreNuevo, setNombreNuevo] = useState<string | null>(null)
  const [confirmarSeparar, setConfirmarSeparar] = useState(false)

  return (
    <details className="mt-6" data-testid="ajustes-del-evento">
      <summary
        className="plegable-summary"
        style={{ minHeight: 48, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: 'var(--text-2)', fontSize: FONT_SIZE.body, fontWeight: 600 }}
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
            <label htmlFor={id} style={{ display: 'block', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--text-2)', marginBottom: 4 }}>Nombre del evento</label>
            <input
              id={id}
              value={nombreNuevo}
              maxLength={NOMBRE_EVENTO_MAX}
              onChange={(e) => setNombreNuevo(e.target.value)}
              autoFocus
              enterKeyHint="done"
              className="w-full rounded-xl border px-3"
              style={{ minHeight: 48, fontSize: FONT_SIZE.body, background: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }}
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
              onClick={() => { void tapGuard(async () => { if (await dos.invertirOrden()) router.refresh() }) }}
            >
              Invertir el orden (torneo 2 arriba)
            </Button>
            {/* Destructiva y rara: separada por una línea y en rojo, pero en voz baja (texto, sin relleno) para que no
                sea lo que más se ve del panel. Igual pide confirmación. */}
            <div className="mt-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
              <Button
                variant="ghost"
                fullWidth
                className="!text-[color:var(--status-closed-fg)] hover:!bg-[color:var(--status-closed-bg)]"
                disabled={!separable || dos.cargando || dos.guardando || !dos.vinculo}
                onClick={() => setConfirmarSeparar(true)}
                data-testid="ajustes-del-evento-separar"
              >
                Separar los torneos
              </Button>
              {!separable && <p style={texto}>Un torneo ya empezó: ya no se pueden separar.</p>}
            </div>
          </div>
        )}
        {dos.errorDeCarga && (
          <div role="alert" className="mt-3">
            <p style={{ ...texto, color: 'var(--status-closed-fg)' }}>No pudimos cargar el evento. Revisa tu conexión.</p>
            <Button variant="nav" className="mt-2" onClick={() => void dos.recargar()}>Reintentar</Button>
          </div>
        )}
        {dos.error && <p role="alert" style={{ ...texto, color: 'var(--status-closed-fg)' }}>{dos.error}</p>}
      </section>
      <ConfirmModal
        isOpen={confirmarSeparar}
        title="¿Separar los torneos?"
        description={`La portada del evento y su link dejan de abrir. Cada torneo sigue con sus inscritos y vuelve a tener su propio link de inscripción. Para volver a unirlos: en «Preparar» de uno de ellos, «${TITULO_UNIR_EN_EVENTO}».`}
        confirmText="Separar"
        cancelText="Cancelar"
        variant="danger"
        onCancel={() => setConfirmarSeparar(false)}
        onConfirm={async () => {
          setConfirmarSeparar(false)
          if (await dos.desvincular()) router.push(VOLVER_A_MIS_TORNEOS.href)
        }}
      />
    </details>
  )
}
