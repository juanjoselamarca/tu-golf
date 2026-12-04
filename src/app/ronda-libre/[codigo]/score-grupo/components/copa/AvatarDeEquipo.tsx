'use client'

import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { getInitials } from '@/lib/golf-data'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'

/**
 * Iniciales del jugador con un anillo del color de su equipo (Junior azul, Senior naranja). Sin lado conocido, anillo
 * neutro. Decorativo: el nombre va al lado, el lector no lo repite.
 */
export function AvatarDeEquipo({ nombre, lado, theme }: { nombre: string; lado: LadoDeCopa | null; theme: ScorerTheme }) {
  return (
    <span
      aria-hidden="true"
      data-lado={lado ?? 'ninguno'}
      style={{
        flex: '0 0 auto', width: '44px', height: '44px', borderRadius: '50%', boxSizing: 'border-box',
        border: `3px solid ${lado ? EQUIPO_DE_COPA[lado].relleno : theme.buttonBorder}`,
        background: theme.bg, color: theme.textMuted,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '14px', fontWeight: 700, letterSpacing: '0.02em',
      }}
    >
      {getInitials(nombre)}
    </span>
  )
}
