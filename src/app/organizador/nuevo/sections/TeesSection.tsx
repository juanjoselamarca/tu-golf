'use client'

// src/app/organizador/nuevo/sections/TeesSection.tsx
//
// Sección "Tees": radio per_player / per_category.
// Sincroniza el modo en TODAS las rondas a la vez.

import type { TournamentConfig, RoundConfig } from '@/lib/draft/types'
import { FONT_SIZE } from '@/lib/font-size'

export interface TeesSectionProps {
  config: TournamentConfig
  applyChange: (partial: Partial<TournamentConfig>) => void
}

type TeeMode = RoundConfig['tee_assignment_mode']

export function TeesSection({ config, applyChange }: TeesSectionProps) {
  const rounds = config.rounds ?? []
  // Derivamos el modo: si todas las rondas coinciden, ése es el modo.
  // Si hay mezcla, por defecto mostramos per_player.
  const modes = new Set(rounds.map((r) => r.tee_assignment_mode))
  const currentMode: TeeMode =
    modes.size === 1 ? (rounds[0]?.tee_assignment_mode ?? 'per_player') : 'per_player'
  const mixed = modes.size > 1

  const setMode = (mode: TeeMode) => {
    const nextRounds = rounds.map((r) => ({ ...r, tee_assignment_mode: mode }))
    applyChange({ rounds: nextRounds })
  }

  return (
    <section style={cardStyle}>
      <h2 style={titleStyle}>Tees</h2>
      <p style={helperStyle}>
        Desde qué tee sale cada jugador. Aplica a todas las rondas.
      </p>

      {mixed && (
        <p style={warnStyle}>
          Hay rondas con modos distintos. Al elegir un modo acá, todas se sincronizan.
        </p>
      )}

      <div style={radioGroupStyle}>
        <label style={radioRowStyle(currentMode === 'per_player')}>
          <input
            type="radio"
            name="tee-mode"
            value="per_player"
            checked={currentMode === 'per_player'}
            onChange={() => setMode('per_player')}
          />
          <div style={radioTextStyle}>
            <span style={radioTitleStyle}>Según cada jugador</span>
            <span style={radioDescStyle}>
              Sale del tee de su categoría, o del que le asignes al inscribirlo.
            </span>
          </div>
        </label>

        <label style={radioRowStyle(currentMode === 'per_category')}>
          <input
            type="radio"
            name="tee-mode"
            value="per_category"
            checked={currentMode === 'per_category'}
            onChange={() => setMode('per_category')}
          />
          <div style={radioTextStyle}>
            <span style={radioTitleStyle}>Uno por categoría</span>
            <span style={radioDescStyle}>
              Todos los de una categoría salen del mismo tee.
            </span>
          </div>
        </label>

        <label style={radioRowStyle(currentMode === 'manual')}>
          <input
            type="radio"
            name="tee-mode"
            value="manual"
            checked={currentMode === 'manual'}
            onChange={() => setMode('manual')}
          />
          <div style={radioTextStyle}>
            <span style={radioTitleStyle}>Tú eliges, jugador por jugador</span>
            <span style={radioDescStyle}>
              Para casos especiales, como un senior en el tee de varones. Se puede
              cambiar incluso con el torneo en juego.
            </span>
          </div>
        </label>
      </div>
    </section>
  )
}

const cardStyle: React.CSSProperties = {
  borderRadius: 14,
  border: '1px solid var(--border)',
  background: 'var(--card-bg)',
  padding: 20,
  fontFamily: '"DM Sans", sans-serif',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
}

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: FONT_SIZE.h2,
  fontWeight: 600,
  color: 'var(--text-primary)',
}

const helperStyle: React.CSSProperties = {
  margin: 0,
  fontSize: FONT_SIZE.caption,
  color: 'var(--text-secondary)',
}

const warnStyle: React.CSSProperties = {
  margin: 0,
  padding: '8px 10px',
  borderRadius: 8,
  background: 'var(--gold-soft)',
  border: '1px solid var(--brand-on-bg)',
  fontSize: FONT_SIZE.caption,
  color: 'var(--text-primary)',
}

const radioGroupStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}

function radioRowStyle(active: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    // Elegida: filete de oro legible sobre el velo canónico (como los chips de «Cómo juegan»);
    // el oro enmarca, no rellena (DESIGN.md P7).
    border: active ? '1.5px solid var(--brand-on-bg)' : '1px solid var(--border-md)',
    background: active ? 'var(--gold-soft)' : 'transparent',
    cursor: 'pointer',
  }
}

const radioTextStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
}

const radioTitleStyle: React.CSSProperties = {
  fontSize: FONT_SIZE.small,
  fontWeight: 600,
  color: 'var(--text-primary)',
}

const radioDescStyle: React.CSSProperties = {
  fontSize: FONT_SIZE.caption,
  color: 'var(--text-secondary)',
}
