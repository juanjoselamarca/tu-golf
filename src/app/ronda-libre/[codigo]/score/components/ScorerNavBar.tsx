'use client'

import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { useTapGuard } from '@/hooks/useTapGuard'

interface ScorerNavBarProps {
  currentHoleIdx: number
  isLastHole: boolean
  canFinalize: boolean
  /** Finalizar en curso: el botón dice "Finalizando..." y ningún botón acepta toques
   *  (Siguiente auto-llena el par y guarda: saldría después de que Finalizar leyó la tarjeta). */
  finalizando: boolean
  /** Descarte en curso: la ronda se está borrando, Finalizar no responde. */
  descartando: boolean
  onPrev: () => void
  onNext: () => void
  onFinalize: () => void
  /**
   * Match play decidido (4&3, `matchDecidido`): «Finalizar match» es la acción principal desde cualquier hoyo y
   * «Siguiente» solo se ofrece hacia un hoyo que el match sí jugó (para corregir). Igual que `GrupoNavBar`.
   */
  matchDecidido?: boolean
  /** Con el match decidido: ¿el hoyo siguiente se jugó? (`hoyoFueraDelMatch`). Sin match, no se mira. */
  siguienteSeJuega?: boolean
  theme: ScorerTheme
}

/** Barra inferior: Anterior / Siguiente / Finalizar (secundario desde el 9; primario en el último o con el match decidido). */
export function ScorerNavBar({
  currentHoleIdx, isLastHole, canFinalize, finalizando, descartando,
  onPrev, onNext, onFinalize, matchDecidido = false, siguienteSeJuega = true, theme,
}: ScorerNavBarProps) {
  // One guard for the three buttons: the second tap of a double tap lands on the next hole (it would fill it with par
  // and skip it) or on the button that appears under the finger (Anterior on hole 2, Finalizar on the last).
  const tapGuard = useTapGuard()
  const finalizarInactivo = finalizando || descartando
  const cierreMatch = matchDecidido && canFinalize
  const finalizarPrincipal = isLastHole || cierreMatch
  const conSiguiente = !isLastHole && (!cierreMatch || siguienteSeJuega)
  // Tres botones (Anterior · Siguiente · Finalizar) en 390 px: Anterior queda solo con la flecha, como en `GrupoNavBar`.
  const tresBotones = currentHoleIdx > 0 && conSiguiente && canFinalize
  return (
    <div style={{
      flexShrink: 0, background: theme.navBg,
      borderTop: `1px solid ${theme.border}`,
      padding: '8px 16px', paddingBottom: 'calc(8px + env(safe-area-inset-bottom))',
      display: 'flex', gap: '8px',
    }}>
      {currentHoleIdx > 0 && (
        <button
          onTouchStart={() => {}}
          onClick={() => { void tapGuard(onPrev) }}
          disabled={finalizando}
          aria-label="Hoyo anterior"
          style={{
            flex: tresBotones ? '0 0 52px' : 1, padding: tresBotones ? '0' : '14px', minHeight: '48px', background: 'transparent',
            color: theme.textMuted, border: `1px solid var(--border)`, whiteSpace: 'nowrap',
            borderRadius: '12px', fontSize: tresBotones ? '18px' : '14px', fontWeight: 400,
            cursor: finalizando ? 'wait' : 'pointer', opacity: finalizando ? 0.5 : 1, WebkitTapHighlightColor: 'transparent',
          }}
        >{tresBotones ? '←' : <>{'←'} Anterior</>}</button>
      )}
      {/* Primary button: Siguiente (secundario o fuera con el match decidido) or Finalizar (on last hole) */}
      {conSiguiente && (
        <button
          onTouchStart={() => {}}
          onClick={() => { void tapGuard(onNext) }}
          disabled={finalizando}
          aria-label="Siguiente hoyo"
          style={{
            flex: cierreMatch ? 1 : 2, padding: cierreMatch ? '12px' : '14px', minHeight: '48px',
            background: cierreMatch ? 'transparent' : 'var(--brand-on-bg)', color: cierreMatch ? 'var(--brand-on-bg)' : 'var(--on-brand-on-bg)',
            border: cierreMatch ? '1px solid rgba(196,153,42,0.4)' : 'none', borderRadius: '12px',
            fontSize: cierreMatch ? '14px' : '16px', fontWeight: cierreMatch ? 500 : 600, whiteSpace: 'nowrap',
            cursor: finalizando ? 'wait' : 'pointer', opacity: finalizando ? 0.5 : 1, WebkitTapHighlightColor: 'transparent',
            touchAction: 'manipulation', letterSpacing: '0.01em',
          }}
        >{cierreMatch ? 'Siguiente' : <>Siguiente {'→'}</>}</button>
      )}
      {/* Finalize button: secondary from hole 9, primary on last hole or with the match decided */}
      {canFinalize && (
        <button
          onTouchStart={() => {}}
          // Not awaited: a slow close must not leave Anterior dead.
          onClick={() => { void tapGuard(() => { onFinalize() }) }}
          disabled={finalizarInactivo}
          aria-busy={finalizando}
          aria-label={finalizando ? 'Finalizando ronda' : cierreMatch ? 'Finalizar match' : 'Finalizar ronda'}
          style={{
            flex: finalizarPrincipal ? 2 : 1, padding: finalizarPrincipal ? '14px' : '12px',
            background: finalizarPrincipal ? 'var(--brand-on-bg)' : 'transparent',
            color: finalizarPrincipal ? 'var(--on-brand-on-bg)' : 'var(--brand-on-bg)',
            border: finalizarPrincipal ? 'none' : '1px solid rgba(196,153,42,0.4)',
            borderRadius: '12px',
            fontSize: finalizarPrincipal ? '16px' : '13px',
            fontWeight: finalizarPrincipal ? 600 : 500,
            cursor: finalizando ? 'wait' : descartando ? 'not-allowed' : 'pointer', opacity: finalizarInactivo ? 0.7 : 1,
            WebkitTapHighlightColor: 'transparent',
            touchAction: 'manipulation', letterSpacing: '0.01em', minHeight: '48px', whiteSpace: 'nowrap',
            transition: 'background 0.3s ease',
          }}
        >{finalizando ? 'Finalizando...' : cierreMatch ? 'Finalizar match' : 'Finalizar ronda ✓'}</button>
      )}
    </div>
  )
}
