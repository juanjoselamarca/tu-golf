'use client'

import { TITULO_UNIR_EN_EVENTO } from '@/golf/torneo/entrada-del-evento'
import type { useTorneoDosFormatos } from '../hooks/useTorneoDosFormatos'
import { TorneoDosFormatosCard } from './TorneoDosFormatosCard'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * «Unir a un evento», plegado: volver a unir dos torneos separados. Solo sin evento, sin unión pendiente, leído y con
 * torneos que se pueden unir (no compite con preparar el torneo). null si no aplica.
 */
export function UnirEnEvento({ dos, tournamentName, unionPendiente, sinEmpezar }: {
  dos: ReturnType<typeof useTorneoDosFormatos>
  tournamentName: string
  unionPendiente: unknown
  sinEmpezar: boolean
}) {
  if (dos.vinculo || unionPendiente || dos.cargando || dos.errorDeCarga || dos.candidatos.length === 0 || !sinEmpezar) return null
  return (
    <details className="mt-6" data-testid="unir-en-evento">
      <summary
        className="plegable-summary"
        style={{ minHeight: 48, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: 'var(--text-2)', fontSize: FONT_SIZE.body, fontWeight: 600 }}
      >
        {TITULO_UNIR_EN_EVENTO}
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="mt-2">
        <TorneoDosFormatosCard dos={dos} tournamentName={tournamentName} sinTitulo />
      </div>
    </details>
  )
}
