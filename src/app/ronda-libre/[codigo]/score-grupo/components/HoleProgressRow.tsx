'use client'

import type React from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'

interface HoleProgressRowProps {
  ordenHoyos: readonly number[]
  currentHole: number
  setCurrentHole: (h: number) => void
  /** ✓: el hoyo tiene score en todas las tarjetas (de `useGrupoScoreboard`). */
  hoyoCompleto: (hoyo: number) => boolean
  /** Punto dorado: alguna tarjeta recibe golpe en el hoyo (sólo neto; de `useGrupoScoreboard`). */
  hoyoConGolpe: (hoyo: number) => boolean
  /** De `useHoleNavigation`: centra el hoyo actual (celdas con `data-hoyo`). */
  progressRowRef: React.RefObject<HTMLDivElement | null>
  theme: ScorerTheme
  /**
   * Una vuelta de 9 a lo ancho (anotador de la copa, pantalla 9): cada hoyo es un botón de ≥44 px que reparte el ancho,
   * en vez de la tira compacta de 22 px donde caben 18 hoyos.
   */
  llena?: boolean
}

/** Fila de hoyos en orden de juego: ✓ cuando todas las tarjetas anotaron, activo resaltado. */
export function HoleProgressRow({
  ordenHoyos, currentHole, setCurrentHole, hoyoCompleto, hoyoConGolpe, progressRowRef, theme, llena = false,
}: HoleProgressRowProps) {
  if (llena) {
    return <FilaDeHoyosLlena ordenHoyos={ordenHoyos} currentHole={currentHole} setCurrentHole={setCurrentHole}
      hoyoCompleto={hoyoCompleto} hoyoConGolpe={hoyoConGolpe} progressRowRef={progressRowRef} theme={theme} />
  }
  return (
    <div style={{ borderBottom: `1px solid ${theme.border}`, flexShrink: 0, overflow: 'hidden' }}>
      <div ref={progressRowRef} style={{ display: 'flex', overflowX: 'auto', padding: '5px 6px', gap: '2px', WebkitOverflowScrolling: 'touch' }}>
        {ordenHoyos.map(h => {
          const isActive = h === currentHole
          const allHaveScore = hoyoCompleto(h)
          const anyPlayerGetsStroke = hoyoConGolpe(h)
          return (
            <div key={h} data-hoyo={h} onClick={() => setCurrentHole(h)} style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '22px', cursor: 'pointer', position: 'relative',
            }}>
              <div style={{ fontSize: '10px', color: isActive ? theme.gold : theme.textMuted, fontWeight: isActive ? 600 : 400, marginBottom: '2px' }}>{h}</div>
              <div style={{
                width: '22px', height: '22px', borderRadius: '3px',
                background: allHaveScore ? 'rgba(196,153,42,0.12)' : isActive ? 'rgba(196,153,42,0.08)' : 'var(--bg)',
                border: isActive ? `1.5px solid ${theme.gold}` : allHaveScore ? '1px solid rgba(196,153,42,0.3)' : `1px solid ${theme.border}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '9px', color: allHaveScore ? theme.gold : 'transparent', fontWeight: 600,
              }}>
                {allHaveScore ? '✓' : ''}
              </div>
              {anyPlayerGetsStroke && (
                <div style={{ position: 'absolute', bottom: '-2px', right: '-1px', width: '6px', height: '6px', borderRadius: '50%', background: '#c4992a', border: '0.5px solid rgba(255,255,255,0.8)' }} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Alto de la casilla de cada hoyo en la vuelta a lo ancho: 44 px, el mínimo táctil en cancha (con 36 px una corrección
 * caía en el hoyo vecino, revisión UX LB Open A2). Con el número encima, el botón mide 61 px.
 */
export const ALTO_CASILLA_HOYO_PX = 44
/** Hueco visual entre casillas: va DENTRO de cada botón (padding), así el área táctil es contigua y no hay tierra de nadie. */
const MEDIO_HUECO_PX = 3

/** La vuelta a lo ancho: número arriba, casilla debajo (✓ anotado en todas, borde dorado el actual, punto = golpe). */
function FilaDeHoyosLlena({
  ordenHoyos, currentHole, setCurrentHole, hoyoCompleto, hoyoConGolpe, progressRowRef, theme,
}: Omit<HoleProgressRowProps, 'llena'>) {
  return (
    <div ref={progressRowRef} style={{ display: 'flex', padding: `4px ${8 - MEDIO_HUECO_PX}px 8px`, borderBottom: `1px solid ${theme.border}`, flexShrink: 0 }}>
      {ordenHoyos.map(h => {
        const activo = h === currentHole
        const completo = hoyoCompleto(h)
        const conGolpe = hoyoConGolpe(h)
        return (
          <button
            key={h}
            type="button"
            data-hoyo={h}
            onClick={() => setCurrentHole(h)}
            aria-label={`Hoyo ${h}${completo ? ', anotado' : ''}${conGolpe ? ', con golpe de ventaja' : ''}`}
            aria-current={activo ? 'step' : undefined}
            style={{
              flex: '1 1 0', minWidth: 0, minHeight: `${ALTO_CASILLA_HOYO_PX + 17}px`, padding: `0 ${MEDIO_HUECO_PX}px`, border: 'none', background: 'none', cursor: 'pointer',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', fontFamily: 'inherit', touchAction: 'manipulation',
            }}
          >
            <span style={{ fontSize: '13px', lineHeight: 1, color: activo ? 'var(--brand-on-bg)' : theme.textMuted, fontWeight: activo ? 700 : 500 }}>{h}</span>
            <span style={{
              position: 'relative', width: '100%', height: `${ALTO_CASILLA_HOYO_PX}px`, borderRadius: '8px', boxSizing: 'border-box',
              background: completo || activo ? 'rgba(196,153,42,0.12)' : theme.card,
              border: activo ? `2px solid ${theme.gold}` : completo ? '1px solid rgba(196,153,42,0.45)' : `1px solid ${theme.border}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '16px', fontWeight: 700, color: 'var(--brand-on-bg)',
            }}>
              {completo ? '✓' : ''}
              {conGolpe && (
                <span aria-hidden="true" style={{ position: 'absolute', bottom: '3px', right: '3px', width: '6px', height: '6px', borderRadius: '50%', background: 'var(--brand-on-bg)' }} />
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
