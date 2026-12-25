'use client'

// src/app/organizador/[slug]/jugadores/components/AccionesDeGestion.tsx
//
// Rare tournament actions, at the end of the page and not in the fixed bar (a destructive action does not go where
// the thumb taps between other things, and the bar covered half the screen; inbox 16-nov): "Eliminar torneo" in draft
// and in progress, "Volver a borrador" with open registrations. In 'open' there is no delete: going back to draft first
// is one extra step before something destructive. A closed tournament is never deleted. Both ask for confirmation
// (`ConfirmModal` via `useTournamentLifecycle`); deleting a started one asks to type its name.
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  tournamentStatus: string
  opening: boolean
  deleting: boolean
  onCancel: () => void
  onRevertToDraft: () => void
}

export function AccionesDeGestion({ tournamentStatus, opening, deleting, onCancel, onRevertToDraft }: Props) {
  if (tournamentStatus !== 'draft' && tournamentStatus !== 'open' && tournamentStatus !== 'in_progress') return null
  const canDelete = tournamentStatus !== 'open'

  return (
    <div style={{ display: 'flex', justifyContent: 'center', marginTop: '32px' }}>
      {canDelete ? (
        <button
          type="button"
          onClick={onCancel}
          disabled={deleting}
          style={{
            background: 'transparent',
            color: 'var(--error-fg)',
            fontWeight: 600,
            fontSize: FONT_SIZE.small,
            padding: '12px 20px',
            minHeight: '44px',
            borderRadius: '12px',
            border: '1px solid var(--error-border)',
            cursor: deleting ? 'not-allowed' : 'pointer',
          }}
        >
          {deleting ? 'Eliminando...' : 'Eliminar torneo'}
        </button>
      ) : (
        <button
          type="button"
          onClick={onRevertToDraft}
          disabled={opening}
          style={{
            background: 'transparent',
            color: 'var(--text-2)',
            fontWeight: 600,
            fontSize: FONT_SIZE.small,
            padding: '12px 20px',
            minHeight: '44px',
            borderRadius: '12px',
            border: '1px solid var(--border-md)',
            cursor: opening ? 'not-allowed' : 'pointer',
          }}
        >
          {opening ? 'Volviendo...' : 'Volver a borrador'}
        </button>
      )}
    </div>
  )
}
