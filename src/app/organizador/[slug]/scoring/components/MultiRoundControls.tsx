// Selector de ronda + botón "Iniciar Ronda N+1" para torneos multi-ronda.

import type { ScoringPlayer } from '@/lib/data/tournaments/scoring'
import { tarjetaDeLaRonda } from '@/golf/tournament-rounds'
import { useTapGuard } from '@/hooks/useTapGuard'
import { FONT_SIZE } from '@/lib/font-size'

interface MultiRoundControlsProps {
  totalRounds: number
  activeRoundNum: number
  players: ScoringPlayer[]
  canStartNextRound: boolean
  startingNextRound: boolean
  onSelectRound: (rn: number) => void
  /** Return the promise of the request: a double tap opens the round once (`useTapGuard`). */
  onStartNextRound: () => unknown
}

export function MultiRoundControls({
  totalRounds,
  activeRoundNum,
  players,
  canStartNextRound,
  startingNextRound,
  onSelectRound,
  onStartNextRound,
}: MultiRoundControlsProps) {
  // `startingNextRound` is state: a second tap before it renders would open the round again.
  const tapGuard = useTapGuard()
  return (
    <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
      {Array.from({ length: totalRounds }, (_, i) => i + 1).map((rn) => {
        const hasRound = players.some((p) => tarjetaDeLaRonda(p.rounds, rn) != null)
        return (
          <button
            key={rn}
            onClick={() => onSelectRound(rn)}
            disabled={!hasRound}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              fontSize: FONT_SIZE.caption,
              fontWeight: activeRoundNum === rn ? 700 : 400,
              border: activeRoundNum === rn ? '2px solid var(--brand-on-bg)' : '1px solid var(--surface-border)',
              background: activeRoundNum === rn ? 'var(--status-open-bg)' : 'transparent',
              color: !hasRound ? 'var(--text-3)' : activeRoundNum === rn ? 'var(--brand-on-bg)' : 'var(--text-2)',
              cursor: hasRound ? 'pointer' : 'not-allowed',
            }}
          >
            Ronda {rn}
          </button>
        )
      })}
      {canStartNextRound && (
        <button
          onClick={() => { void tapGuard(onStartNextRound) }}
          disabled={startingNextRound}
          style={{
            padding: '10px 20px',
            borderRadius: '8px',
            fontSize: FONT_SIZE.small,
            fontWeight: 700,
            border: '2px solid var(--brand-on-bg)',
            background: 'var(--brand-on-bg)',
            color: 'var(--text)',
            cursor: startingNextRound ? 'not-allowed' : 'pointer',
            opacity: startingNextRound ? 0.7 : 1,
            marginLeft: 'auto',
          }}
        >
          {startingNextRound ? 'Creando...' : `Iniciar Ronda ${activeRoundNum + 1}`}
        </button>
      )}
    </div>
  )
}
