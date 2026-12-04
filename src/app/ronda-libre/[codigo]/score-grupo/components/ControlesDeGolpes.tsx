'use client'

import type { CSSProperties, ReactNode } from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { puedeSumarGolpe, puedeRestarGolpe } from '@/golf/ronda-libre/golpes-por-hoyo'

/**
 * − [golpes] + de un jugador en el hoyo: la misma tecla para la tarjeta de cada jugador (`PlayerScoreCard`) y la fila
 * del match de la copa (`FilaDeJugadorDelMatch`). Lo del centro (número, vacío, «—») lo pinta quien la usa.
 * `sinGolpesQueAnotar`: hoyo ganado por concesión o que ya no se juega: − / + deshabilitados.
 */
export function ControlesDeGolpes({
  golpes, sinGolpesQueAnotar, resaltado, pending, onChange, theme, children, despues, estilo,
}: {
  /** Golpes anotados en el hoyo (undefined = sin anotar). */
  golpes: number | undefined
  sinGolpesQueAnotar: boolean
  /** A1 anti-toque o golpes por reemplazar: el − se tiñe de dorado. */
  resaltado: boolean
  /** A1 anti-toque: hay un cambio esperando el segundo toque. */
  pending: boolean
  onChange: (delta: number) => void
  theme: ScorerTheme
  /** Lo que va entre − y +. */
  children: ReactNode
  /** Tecla extra a la derecha del + (Skins: la X). */
  despues?: ReactNode
  /** Ajustes del contenedor (la fila del match va alineada a la derecha). */
  estilo?: CSSProperties
}) {
  const puedeRestar = !sinGolpesQueAnotar && puedeRestarGolpe(golpes)
  const puedeSumar = !sinGolpesQueAnotar && puedeSumarGolpe(golpes)
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px', ...estilo }}>
      <button
        onClick={() => onChange(-1)}
        disabled={!puedeRestar}
        style={{
          width: '52px', height: '52px', borderRadius: '14px',
          fontSize: '24px', fontWeight: 300,
          background: resaltado ? 'rgba(196,153,42,0.2)' : 'var(--bg)',
          color: theme.text,
          border: resaltado ? '1px solid rgba(196,153,42,0.55)' : `1px solid ${theme.buttonBorder}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          touchAction: 'manipulation', userSelect: 'none',
          opacity: puedeRestar ? 1 : 0.3,
          cursor: sinGolpesQueAnotar ? 'default' : 'pointer',
          transition: 'background 0.2s, border 0.2s',
        }}
      >
        {'−'}
      </button>

      {children}

      <button
        onClick={() => onChange(1)}
        disabled={!puedeSumar}
        style={{
          width: '52px', height: '52px', borderRadius: '14px',
          fontSize: '24px', fontWeight: 600,
          background: pending ? '#d4a843' : theme.gold,
          color: 'var(--brand-dark)',
          border: pending ? '2px solid rgba(255,255,255,0.6)' : 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          touchAction: 'manipulation', userSelect: 'none',
          opacity: puedeSumar ? 1 : 0.3,
          cursor: sinGolpesQueAnotar ? 'default' : 'pointer',
          transition: 'background 0.2s, border 0.2s',
        }}
      >
        +
      </button>

      {despues}
    </div>
  )
}
