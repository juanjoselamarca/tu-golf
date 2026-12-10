'use client'

import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { AVISO_FALTAN_GOLPES } from '../hooks/usePasoDeHoyo'

/** Ancho del número en la fila del match (sin anotar, anotado o «no se juega»): igual en los tres, nada salta. */
export const ANCHO_NUMERO_COMPACTO = '48px'

/**
 * El número de un hoyo sin anotar, en todas las tarjetas: el PAR en gris, que «Siguiente» confirma (y − / + parten de
 * él). A la vista solo el número; el lector de pantalla oye «Par 4, sin anotar» (un «4» a secas no distingue el par
 * que se propone del 4 anotado).
 */
export function ParSinAnotar({ par }: { par: number }) {
  return (
    <>
      <span aria-hidden="true">{par}</span>
      <span className="sr-only">{textoParSinAnotar(par)}</span>
    </>
  )
}

/** Lo que el lector de pantalla dice del número sin anotar (`ParSinAnotar`). */
export function textoParSinAnotar(par: number): string {
  return `Par ${par}, sin anotar`
}

/**
 * El hoyo que el match ya no juega (decidido antes, 3&2) en la tarjeta de un torneo: un «—» que NO es botón ni invita a
 * anotar (el par en gris de un hoyo por jugar sí se anota). Mismo tamaño que el número para que la tarjeta no salte. `sinTexto`: el
 * ganador de un hoyo dado (el chip ya dice «✓ Ganó»).
 */
export function HoyoQueNoSeJuega({ theme, sinTexto, compacto }: { theme: ScorerTheme; sinTexto?: boolean; compacto?: boolean }) {
  return (
    <div style={{ minWidth: compacto ? ANCHO_NUMERO_COMPACTO : '80px', minHeight: compacto ? '52px' : '64px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px' }}>
      <span aria-hidden="true" style={{ fontFamily: 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace', fontSize: '36px', fontWeight: 700, lineHeight: 1, color: theme.scoreDimmed }}>—</span>
      {!sinTexto && <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-2)', lineHeight: 1.2 }}>No se juega</span>}
    </div>
  )
}

/** Debajo del stepper, en el hoyo al que llevó un cierre frenado: qué falta, en rojo y sin depender del color (texto). */
export function AvisoFaltanGolpes() {
  return (
    <p role="alert" style={{ margin: '10px 0 0', textAlign: 'center', fontSize: '14px', fontWeight: 700, color: 'var(--error-fg)' }}>
      {AVISO_FALTAN_GOLPES}
    </p>
  )
}

/** Borde de la tarjeta a la que le faltan los golpes (tras un cierre frenado). */
export const BORDE_FALTAN_GOLPES = '2px solid var(--error-border)'
