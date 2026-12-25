import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { buttonClassName } from '@/components/ui/button-classes'
import { nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import { rutaPanelDelTorneo, VOLVER_A_MIS_TORNEOS } from '@/golf/torneo/entrada-del-evento'
import type { TorneoConocidoDelEvento } from '@/lib/data/panel-del-evento'
import { FONT_SIZE } from '@/lib/font-size'

/** Por qué no hay panel del evento: un torneo no se pudo leer, o el organizador organiza solo uno de los dos. */
export type MotivoSinPanel = 'incompleto' | 'organizas_uno'

const TEXTO: Record<MotivoSinPanel, string> = {
  incompleto: 'No pudimos armar el panel del evento. Entra a cada torneo desde acá.',
  organizas_uno: 'Organizas solo uno de los torneos de este evento. Entra a él desde acá.',
}

/**
 * El panel del evento cuando no se puede armar completo. En vez de devolver a Mis torneos (cuya tarjeta del evento
 * trae de vuelta acá: un bucle), ofrece entrar al panel de cada torneo que sí se conoce.
 */
export function PanelDelEventoNoDisponible({ nombre, torneos, motivo }: {
  nombre: string | null
  torneos: readonly TorneoConocidoDelEvento[]
  motivo: MotivoSinPanel
}) {
  return (
    <div className="grow shrink-0" style={{ background: 'var(--bg)', paddingBottom: 'calc(44px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="mx-auto max-w-[640px] px-4 pt-3">
        <Link href={VOLVER_A_MIS_TORNEOS.href} className="inline-flex min-h-[44px] items-center gap-1.5 text-body" style={{ color: 'var(--text-2)' }}>
          <span aria-hidden="true" style={{ fontSize: FONT_SIZE.h2 }}>←</span> {VOLVER_A_MIS_TORNEOS.texto}
        </Link>
        <p className="mt-1 text-caption font-semibold" style={{ color: 'var(--text-2)' }}>Evento</p>
        <h1
          className="mt-0.5 text-h1 leading-tight"
          style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', color: 'var(--text)', overflowWrap: 'anywhere' }}
        >
          {nombre ?? 'Evento no disponible'}
        </h1>
        <p role="status" className="mt-3 text-body" style={{ color: 'var(--text-2)' }} data-testid="panel-evento-no-disponible">
          {torneos.length > 0 ? TEXTO[motivo] : 'No encontramos este evento, o ya no tienes acceso a él.'}
        </p>
        {torneos.length > 0 ? (
          <ul className="mt-5 flex flex-col gap-3">
            {torneos.map((t) => (
              <li key={t.id}>
                <Link
                  href={rutaPanelDelTorneo(t.slug)}
                  className="flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border px-4 py-3"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                  data-testid="panel-evento-torneo-conocido"
                >
                  <span className="min-w-0 text-base font-semibold" style={{ color: 'var(--text)', overflowWrap: 'anywhere' }}>
                    {nombre ? nombreEnElEvento(t.name, nombre) : t.name}
                  </span>
                  <ChevronRight size={20} aria-hidden="true" style={{ color: 'var(--text-2)', flexShrink: 0 }} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Link href={VOLVER_A_MIS_TORNEOS.href} className={`${buttonClassName({ variant: 'ghost', fullWidth: true })} mt-5`}>
            Ir a {VOLVER_A_MIS_TORNEOS.texto}
          </Link>
        )}
      </div>
    </div>
  )
}
