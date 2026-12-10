'use client'

import type { CSSProperties, ReactNode } from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'
import { puedeSumarGolpe, puedeRestarGolpe } from '@/golf/ronda-libre/golpes-por-hoyo'

/**
 * − [golpes] + en el hoyo: la misma tecla para la tarjeta de cada jugador (`PlayerScoreCard`), la del equipo de bola
 * compartida (`SharedBallTeamCard`) y la fila
 * del match de la copa (`FilaDeJugadorDelMatch`). Lo del centro (número, vacío, «—») lo pinta quien la usa.
 * `sinGolpesQueAnotar`: hoyo ganado por concesión o que ya no se juega: − / + deshabilitados.
 */
export function ControlesDeGolpes({
  golpes, sinGolpesQueAnotar, resaltado, pending, onChange, theme, children, despues, estilo, anchoBoton = '52px', bloqueada = false,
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
  /** Ancho de − y + (la fila del match en 360 px los angosta; nunca bajo 44 px). Por defecto 52 px. */
  anchoBoton?: string
  /** Tarjeta congelada (repintando desde el servidor, finalizando): − / + deshabilitados y con aspecto de tal. */
  bloqueada?: boolean
}) {
  const puedeRestar = !bloqueada && !sinGolpesQueAnotar && puedeRestarGolpe(golpes)
  const puedeSumar = !bloqueada && !sinGolpesQueAnotar && puedeSumarGolpe(golpes)
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px', ...estilo }}>
      <button
        onClick={() => onChange(-1)}
        disabled={!puedeRestar}
        style={{
          width: anchoBoton, height: DENSIDAD_SCORER.altoBoton, borderRadius: '14px',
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
          width: anchoBoton, height: DENSIDAD_SCORER.altoBoton, borderRadius: '14px',
          fontSize: '24px', fontWeight: 600,
          background: pending ? '#d4a843' : 'var(--brand-on-bg)',
          color: pending ? 'var(--brand-dark)' : 'var(--on-brand-on-bg)',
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

/** A1 anti-toque: el cambio de este jugador en el hoyo espera el segundo toque. */
export function AvisoSegundoToque() {
  return (
    <div style={{
      textAlign: 'center', marginBottom: '8px',
      fontSize: '11px', fontWeight: 600, color: 'var(--brand-on-bg)',
      background: 'rgba(196,153,42,0.12)',
      border: '1px solid rgba(196,153,42,0.35)',
      borderRadius: '8px', padding: '6px 10px',
      animation: 'livePulse 1.2s ease-in-out infinite',
    }}>
      Toca otra vez para cambiar el score
    </div>
  )
}
