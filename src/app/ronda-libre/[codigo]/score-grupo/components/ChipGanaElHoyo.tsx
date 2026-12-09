'use client'

import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { TEXTO_SOBRE_LADO } from '@/lib/torneo/colores-de-copa'

/** Alto de la píldora «Gana el hoyo»: la píldora visible ES el área de toque (44 px, con guante y al sol). */
export const ALTO_CHIP_GANA_EL_HOYO = '44px'

/**
 * «Gana el hoyo» (hoyo dado, Regla 3.2b): la píldora visible mide 44 px de alto y es toda el área de toque (antes 32
 * visibles dentro de un área de 44 con márgenes negativos que la fila de abajo tapaba: se tocaba ~36). Ganado: lleno
 * y «✓»; tocarlo de nuevo deshace. Sin `colorEquipo`, el lleno es el color del texto (contraste máximo en claro y
 * oscuro, al sol); en la copa, el relleno del equipo del que lo ganó (`EQUIPO_DE_COPA`) con el texto de la copa
 * encima (`--copa-sobre-lado`, AA sobre los dos lados en los dos temas). Por confirmar (el toque reemplazaría golpes
 * del rival): dorado fijo (sin pulso: al sol el pulso baja el contraste) y «Toca otra vez».
 * `oculto` (la fila del que dio el hoyo): no se ve, no se toca ni se lee, pero guarda su alto — sin él la tarjeta se
 * encogía ~13 px al dar el hoyo y la píldora recién tocada subía bajo el dedo (Fable #1000 P2-2).
 */
export function ChipGanaElHoyo({ gano, ganoConGolpes = false, porConfirmar, onTocar, theme, colorEquipo, colorTexto, disabled = false, oculto = false }: {
  gano: boolean
  /**
   * Ganó el hoyo con sus golpes (neto, `ganadorDelHoyoConGolpes`): no hay nada que tocar, así que no es botón; se ve
   * «✓ Ganó el hoyo» con el borde de su equipo (sin relleno: el relleno es el hoyo dado, que se deshace tocándolo).
   */
  ganoConGolpes?: boolean
  porConfirmar: boolean
  onTocar: () => void
  theme: ScorerTheme
  /** Relleno del equipo (`var(--copa-a)` / `var(--copa-b)`); sin él, el color del texto. */
  colorEquipo?: string
  /** Texto del equipo sobre la tarjeta (`EQUIPO_DE_COPA[lado].texto`) para «✓ Ganó el hoyo» con golpes. */
  colorTexto?: string
  /** Tarjeta congelada (repintando, finalizando): no responde y se ve apagado. */
  disabled?: boolean
  /** Guarda el lugar sin verse (`visibility: hidden`: fuera del toque, del foco y del lector). */
  oculto?: boolean
}) {
  const lleno = colorEquipo
    ? { background: colorEquipo, color: TEXTO_SOBRE_LADO, border: `1px solid ${colorEquipo}` }
    : { background: theme.text, color: theme.card, border: `1px solid ${theme.text}` }
  if (ganoConGolpes && !gano && !porConfirmar && !oculto) {
    return (
      <span
        data-testid="gano-el-hoyo-con-golpes"
        style={{
          display: 'inline-flex', alignItems: 'center', gap: '4px', height: ALTO_CHIP_GANA_EL_HOYO, margin: '2px 0 0', padding: '0 14px',
          borderRadius: '999px', whiteSpace: 'nowrap', fontSize: '13px', fontWeight: 700, background: 'transparent',
          color: colorTexto ?? theme.text, border: `2px solid ${colorEquipo ?? theme.text}`, opacity: disabled ? 0.4 : 1,
        }}
      >
        ✓ Ganó el hoyo
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={onTocar}
      disabled={disabled || oculto}
      aria-hidden={oculto || undefined}
      tabIndex={oculto ? -1 : undefined}
      aria-pressed={gano}
      aria-label={porConfirmar ? 'Gana el hoyo: toca otra vez para confirmar' : undefined}
      style={{
        minHeight: ALTO_CHIP_GANA_EL_HOYO, padding: 0, margin: '2px 0 0', background: 'transparent', border: 'none',
        display: 'inline-flex', alignItems: 'center', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1, touchAction: 'manipulation', userSelect: 'none', fontFamily: 'inherit',
        ...(oculto ? { visibility: 'hidden' as const } : {}),
      }}
    >
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: '4px', height: ALTO_CHIP_GANA_EL_HOYO, padding: '0 14px', borderRadius: '999px', whiteSpace: 'nowrap',
        fontSize: '13px', fontWeight: 700,
        ...(gano
          ? lleno
          : porConfirmar
            ? { background: 'rgba(196,153,42,0.16)', color: 'var(--brand-on-bg)', border: '2px solid var(--brand)' }
            : { background: 'transparent', color: theme.text, border: `1px solid ${theme.buttonBorder}` }),
      }}>
        {gano ? '✓ Ganó el hoyo' : porConfirmar ? 'Toca otra vez' : 'Gana el hoyo'}
      </span>
    </button>
  )
}
