'use client'

import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'
import { useTapGuard } from '@/hooks/useTapGuard'
import { botonFinalizarDeLaBarra } from '@/components/ronda/finalizar-copy'

export interface GrupoNavBarProps {
  currentHoleIdx: number
  /**
   * El número del hoyo anterior (`ordenHoyos[currentHoleIdx - 1]`): con tres botones, Anterior dice «← 8». Una flecha
   * sola repetía la ← de salir de arriba (Fable #1026 P1-A).
   */
  hoyoAnterior?: number
  isLastHole: boolean
  canFinalize: boolean
  finalizing: boolean
  /** Tarjeta congelada (`tarjetaCongelada`: finalizando, descartando o cambiando quién anota): ni Finalizar ni Siguiente responden, y se ven inactivos. */
  congelada: boolean
  /**
   * Repintando desde el servidor una tarjeta de torneo que volvió a este teléfono (`repintando`): la tarjeta está
   * congelada y el botón principal lo dice («Actualizando…»), para que no parezcan botones muertos.
   */
  actualizando?: boolean
  onPrev: () => void
  /** Return the promise of an async advance: the button ignores taps until it lands, plus a cooldown (`useTapGuard`). */
  onNext: () => void | Promise<unknown>
  onFinalize: () => void
  /**
   * Un celular por equipo: el botón de cerrar es «Terminar mi equipo» (cada celular cierra su tarjeta y la ronda se cierra
   * sola con el último), en el mismo lugar y tamaño que Finalizar.
   */
  terminaEquipo?: boolean
  /**
   * Match play decidido (4&3, `MatchResult.isFinished`): cerrar es la acción principal («Finalizar match») desde
   * cualquier hoyo, y «Siguiente» solo se ofrece hacia un hoyo que el match sí jugó (para corregir). Los hoyos que no se
   * juegan no se recorren.
   */
  matchDecidido?: boolean
  /** Con el match decidido: ¿el hoyo siguiente se jugó? (`hoyoFueraDelMatch`). Sin match, no se mira. */
  siguienteSeJuega?: boolean
  /** Match play: el botón dice «Finalizar match», como su hoja (`botonFinalizarDeLaBarra`). */
  esMatch?: boolean
  theme: ScorerTheme
}

/** Nombre de Anterior con tres botones, donde solo se ve «← 8». */
export const ETIQUETA_HOYO_ANTERIOR = 'Hoyo anterior'

/** Barra inferior del scorer de grupo: Anterior / Siguiente / Finalizar (o «Terminar mi equipo», un celular por equipo). */
export function GrupoNavBar({
  currentHoleIdx, hoyoAnterior, isLastHole, canFinalize, finalizing, congelada, actualizando = false,
  onPrev, onNext, onFinalize, terminaEquipo = false, matchDecidido = false, siguienteSeJuega = true, esMatch = false, theme,
}: GrupoNavBarProps) {
  // One guard for the three buttons: the second tap of a double tap lands on the next hole (it would confirm it with
  // par and skip it) or on the button that appears under the finger (Anterior on hole 2, Finalizar on the last).
  const tapGuard = useTapGuard()
  const finalizarInactivo = finalizing || congelada
  // Finalizar es el botón principal en el último hoyo o con el match decidido; «Siguiente» se oculta en el último hoyo
  // y, con el match decidido, cuando el siguiente ya no se juega.
  const cierreMatch = matchDecidido && canFinalize && !terminaEquipo
  const finalizarPrincipal = isLastHole || cierreMatch
  const conSiguiente = !isLastHole && (!cierreMatch || siguienteSeJuega)
  // Finalizando gana (ya lo dice su botón); si no, el botón principal (Siguiente, o Finalizar en el último hoyo).
  const avisoActualizando = actualizando && !finalizing
  // Con la tarjeta congelada el toque en «Siguiente» no hace nada (`accionesDeLaTarjeta`): se ve inactivo. En una salida
  // de dos matches, uno dice «Finalizando…» en su tarjeta y el pie se tragaba el toque con cara de activo (4-dic).
  const siguienteInactivo = avisoActualizando || congelada
  // Desde el hoyo 9 caben tres botones (Anterior · Siguiente · Finalizar): en 390 px los textos largos partían en dos
  // líneas (Juanjo, 26-nov). Con tres, Anterior queda con la flecha y el número del hoyo de destino («← 8», no una ←
  // sola igual a la de salir de arriba) y Finalizar sin «ronda ✓» a la vista (el nombre accesible sigue completo).
  // Ningún botón parte su texto.
  const tresBotones = currentHoleIdx > 0 && conSiguiente && canFinalize
  const finalizar = botonFinalizarDeLaBarra({ cierreMatch, tresBotones, esMatch })
  return (
    <div style={{
      flexShrink: 0, background: theme.navBg,
      borderTop: `1px solid ${theme.border}`,
      padding: `${DENSIDAD_SCORER.barraPy} 16px`, paddingBottom: `calc(${DENSIDAD_SCORER.barraPy} + env(safe-area-inset-bottom))`,
      display: 'flex', gap: '8px',
    }}>
      {siguienteInactivo && <span role="status" className="sr-only">{avisoActualizando ? 'Actualizando la tarjeta' : 'Guardando la tarjeta'}</span>}
      {currentHoleIdx > 0 && (
        <button
          onClick={() => { void tapGuard(onPrev) }}
          aria-label={tresBotones ? ETIQUETA_HOYO_ANTERIOR : undefined}
          style={{
            flex: tresBotones ? '0 0 64px' : 1, padding: tresBotones ? '0' : '14px', background: 'transparent',
            color: theme.textMuted, border: '1px solid #e2e8f0',
            borderRadius: '12px', fontSize: tresBotones ? '18px' : '14px', fontWeight: 400,
            cursor: 'pointer', minHeight: '48px', whiteSpace: 'nowrap',
          }}
        >
          {tresBotones ? (hoyoAnterior != null ? `← ${hoyoAnterior}` : '←') : '← Anterior'}
        </button>
      )}
      {/* Primary: Siguiente (oculto en el último hoyo; con el match decidido, secundario o fuera) */}
      {conSiguiente && (
        <button
          onClick={() => { void tapGuard(onNext) }}
          disabled={siguienteInactivo}
          aria-busy={siguienteInactivo || undefined}
          style={{
            flex: cierreMatch ? 1 : 2, padding: cierreMatch ? '12px' : '14px',
            background: cierreMatch ? 'transparent' : theme.gold, color: cierreMatch ? 'var(--brand-on-bg)' : 'var(--brand-dark)',
            border: cierreMatch ? '1px solid rgba(196,153,42,0.4)' : 'none', borderRadius: '12px',
            fontSize: cierreMatch ? '14px' : '16px', fontWeight: cierreMatch ? 500 : 600,
            cursor: siguienteInactivo ? 'wait' : 'pointer', minHeight: '48px', whiteSpace: 'nowrap',
            touchAction: 'manipulation', letterSpacing: '0.01em',
            opacity: siguienteInactivo ? 0.7 : 1,
          }}
        >
          {avisoActualizando ? 'Actualizando…' : cierreMatch ? 'Siguiente' : <>Siguiente {'→'}</>}
        </button>
      )}
      {/* Finalize: secundario desde el hoyo 9; principal en el último hoyo o con el match decidido */}
      {canFinalize && (
        <button
          // Not awaited: a slow close must not leave Anterior dead.
          onClick={() => { void tapGuard(() => { onFinalize() }) }}
          disabled={finalizarInactivo}
          aria-label={finalizing ? undefined : terminaEquipo ? 'Terminar mi equipo' : finalizar.nombre}
          style={{
            flex: finalizarPrincipal ? 2 : 1, padding: finalizarPrincipal ? '14px' : '12px',
            background: finalizing ? '#9ca3af' : finalizarPrincipal ? theme.gold : 'transparent',
            color: finalizing || finalizarPrincipal ? 'var(--brand-dark)' : 'var(--brand-on-bg)',
            border: finalizarPrincipal ? 'none' : `1px solid rgba(196,153,42,0.4)`,
            borderRadius: '12px',
            fontSize: finalizarPrincipal ? '16px' : '13px',
            fontWeight: finalizarPrincipal ? 600 : 500,
            cursor: finalizarInactivo ? 'not-allowed' : 'pointer', minHeight: '48px', whiteSpace: 'nowrap',
            touchAction: 'manipulation', letterSpacing: '0.01em',
            transition: 'background 0.2s ease',
            opacity: finalizarInactivo ? 0.7 : 1,
          }}
        >
          {avisoActualizando && !conSiguiente
            ? 'Actualizando…'
            : terminaEquipo
              ? (finalizing ? 'Terminando…' : tresBotones ? 'Terminar' : 'Terminar mi equipo')
              : finalizing ? 'Finalizando…' : finalizar.texto}
        </button>
      )}
    </div>
  )
}
