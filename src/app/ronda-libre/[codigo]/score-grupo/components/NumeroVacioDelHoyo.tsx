'use client'

import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { AVISO_FALTAN_GOLPES } from '../hooks/usePasoDeHoyo'

/** Ancho del número en la fila del match (vacío «Par N», anotado o «no se juega»): igual en los tres, nada salta. */
export const ANCHO_NUMERO_COMPACTO = '56px'

/**
 * El número de un hoyo sin anotar en la tarjeta de un torneo (LB-16, `usePasoDeHoyo`): vacío (—), nunca el par en gris
 * que «Siguiente» guardaría sin que nadie lo eligiera. Es un botón: tocarlo anota el par (con − y + anota par−1 y
 * par+1), así cualquier score frecuente se anota con un toque y se confirma con «Siguiente». 80×64 px, legible al sol.
 */
export function NumeroVacioDelHoyo({ par, onTocar, theme, compacto, disabled = false }: {
  par: number; onTocar: () => void; theme: ScorerTheme
  /** Fila compacta con la tarjeta congelada (repintando, finalizando): el «—» no anota y se ve apagado. */
  disabled?: boolean
  /**
   * Fila del match de la copa: la misma caja punteada con «Par N» que la pareja, angosta (`ANCHO_NUMERO_COMPACTO`) para
   * que el nombre quepa. Antes era solo un «—» tenue y el anotador no sabía que se podía tocar (simulación LB 9-dic).
   */
  compacto?: boolean
}) {
  if (compacto) {
    return (
      <button
        type="button"
        onClick={onTocar}
        disabled={disabled}
        aria-label={`Anotar par ${par}`}
        style={{
          minWidth: ANCHO_NUMERO_COMPACTO, minHeight: '52px', padding: '2px 4px', borderRadius: '12px',
          border: `2px dashed ${theme.buttonBorder}`, background: 'transparent', color: theme.text, opacity: disabled ? 0.4 : 1,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px',
          cursor: disabled ? 'default' : 'pointer', touchAction: 'manipulation', userSelect: 'none', fontFamily: 'inherit',
        }}
      >
        <span aria-hidden="true" style={{ fontFamily: 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace', fontSize: '24px', fontWeight: 700, lineHeight: 1 }}>—</span>
        <span aria-hidden="true" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-2)', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Par {par}</span>
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={onTocar}
      aria-label={`Anotar par ${par}`}
      style={{
        minWidth: '80px', minHeight: '64px', padding: '4px 8px', borderRadius: '14px',
        border: `2px dashed ${theme.buttonBorder}`, background: 'transparent', color: theme.text,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px',
        cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none', fontFamily: 'inherit',
      }}
    >
      <span aria-hidden="true" style={{ fontFamily: 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace', fontSize: '36px', fontWeight: 700, lineHeight: 1 }}>—</span>
      <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-2)', lineHeight: 1.2 }}>Par {par}</span>
    </button>
  )
}

/**
 * El hoyo que el match ya no juega (decidido antes, 3&2) en la tarjeta de un torneo: un «—» que NO es botón ni invita a
 * anotar (el número vacío de al lado sí lo es). Mismo tamaño que el número para que la tarjeta no salte. `sinTexto`: el
 * ganador de un hoyo dado (el chip ya dice «✓ Ganó el hoyo»).
 */
export function HoyoQueNoSeJuega({ theme, sinTexto, compacto }: { theme: ScorerTheme; sinTexto?: boolean; compacto?: boolean }) {
  return (
    <div style={{ minWidth: compacto ? ANCHO_NUMERO_COMPACTO : '80px', minHeight: compacto ? '52px' : '64px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px' }}>
      <span aria-hidden="true" style={{ fontFamily: 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace', fontSize: '36px', fontWeight: 700, lineHeight: 1, color: theme.scoreDimmed }}>—</span>
      {!sinTexto && <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-2)', lineHeight: 1.2 }}>No se juega</span>}
    </div>
  )
}

/** Debajo del stepper, tras un «Siguiente» frenado: qué falta, en rojo y sin depender del color (texto). */
export function AvisoFaltanGolpes() {
  return (
    <p role="alert" style={{ margin: '10px 0 0', textAlign: 'center', fontSize: '14px', fontWeight: 700, color: 'var(--error-fg)' }}>
      {AVISO_FALTAN_GOLPES}
    </p>
  )
}

/** Borde de la tarjeta a la que le faltan los golpes (tras un «Siguiente» frenado). */
export const BORDE_FALTAN_GOLPES = '2px solid var(--error-border)'
