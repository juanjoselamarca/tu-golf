'use client'

import type React from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'

interface HoleProgressRowProps {
  ordenHoyos: readonly number[]
  currentHole: number
  setCurrentHole: (h: number) => void
  /** Anotado (barra bajo el número): el hoyo tiene score en todas las tarjetas (de `useGrupoScoreboard`). */
  hoyoCompleto: (hoyo: number) => boolean
  /** Punto dorado: alguna tarjeta recibe golpe en el hoyo (sólo neto; de `useGrupoScoreboard`). */
  hoyoConGolpe: (hoyo: number) => boolean
  /** De `useHoleNavigation`: centra el hoyo actual (celdas con `data-hoyo`). */
  progressRowRef: React.RefObject<HTMLDivElement | null>
  theme: ScorerTheme
}

/**
 * La marca de «hoyo anotado», la misma en las dos tiras: un ✓ en `--brand-on-bg` (texto AA). No es solo color (Fable
 * 10-dic P2: el relleno dorado al 12 % quedaba ~1,1:1 contra la casilla blanca). En la vuelta de 9 va en la esquina de
 * arriba a la derecha y el punto de golpe en la de abajo: no chocan (Juanjo 10-dic, variante B; reemplaza la barra al
 * pie). En la tira de 18 el número va fuera de la casilla, así que el ✓ va al centro de ella.
 */
function MarcaDeHoyoAnotado({ enEsquina }: { enEsquina: boolean }) {
  return (
    <span data-testid="marca-hoyo-anotado" aria-hidden="true" style={{
      position: 'absolute', ...(enEsquina ? { top: '2px', right: '4px' } : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }),
      fontSize: '11px', fontWeight: 800, lineHeight: 1, color: 'var(--brand-on-bg)',
    }}>✓</span>
  )
}

/** Fila de hoyos en orden de juego: el ✓ de anotado cuando todas las tarjetas anotaron, activo resaltado. */
export function HoleProgressRow({
  ordenHoyos, currentHole, setCurrentHole, hoyoCompleto, hoyoConGolpe, progressRowRef, theme,
}: HoleProgressRowProps) {
  // Una vuelta de 9 (o menos) va a lo ancho, en todos los scorers: cada hoyo un botón de ≥44 px que reparte el ancho. Con
  // 18 no caben: la tira compacta de 22 px, que se desliza.
  if (ordenHoyos.length <= 9) {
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
              <div style={{ fontSize: '10px', color: isActive || allHaveScore ? 'var(--brand-on-bg)' : theme.textMuted, fontWeight: isActive || allHaveScore ? 700 : 400, marginBottom: '2px' }}>{h}</div>
              <div style={{
                position: 'relative', width: '22px', height: '22px', borderRadius: '3px', boxSizing: 'border-box',
                background: allHaveScore ? 'rgba(196,153,42,0.12)' : isActive ? 'rgba(196,153,42,0.08)' : 'var(--bg)',
                border: isActive ? `1.5px solid ${theme.gold}` : allHaveScore ? '1px solid rgba(196,153,42,0.3)' : `1px solid ${theme.border}`,
              }}>
                {allHaveScore && <MarcaDeHoyoAnotado enEsquina={false} />}
              </div>
              {anyPlayerGetsStroke && (
                <div style={{ position: 'absolute', bottom: '-2px', right: '-1px', width: '6px', height: '6px', borderRadius: '50%', background: 'var(--brand-on-bg)' }} />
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
 * caía en el hoyo vecino, revisión UX LB Open A2). El número va dentro de la casilla (inbox 10-dic: encima costaba 17 px
 * de alto que le faltaban al segundo match), así el botón mide lo mismo que la casilla.
 */
export const ALTO_CASILLA_HOYO_PX = 44
/** Hueco visual entre casillas: va DENTRO de cada botón (padding), así el área táctil es contigua y no hay tierra de nadie. */
const MEDIO_HUECO_PX = 3

/**
 * La vuelta a lo ancho: el número del hoyo dentro de su casilla (número en dorado 700 con el ✓ arriba a la derecha = anotado en
 * todas; borde dorado grueso = el actual; blanca con el número gris = por jugar; punto abajo a la derecha = golpe de
 * ventaja). Como la tira de hoyos de Garmin / The Grint.
 */
function FilaDeHoyosLlena({
  ordenHoyos, currentHole, setCurrentHole, hoyoCompleto, hoyoConGolpe, progressRowRef, theme,
}: HoleProgressRowProps) {
  return (
    <div ref={progressRowRef} style={{ display: 'flex', padding: `${DENSIDAD_SCORER.franjaPy} ${8 - MEDIO_HUECO_PX}px`, borderBottom: `1px solid ${theme.border}`, flexShrink: 0 }}>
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
              flex: '1 1 0', minWidth: 0, minHeight: `${ALTO_CASILLA_HOYO_PX}px`, padding: `0 ${MEDIO_HUECO_PX}px`, border: 'none', background: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', fontFamily: 'inherit', touchAction: 'manipulation',
            }}
          >
            <span className="num" style={{
              position: 'relative', width: '100%', height: `${ALTO_CASILLA_HOYO_PX}px`, borderRadius: '8px', boxSizing: 'border-box',
              background: completo || activo ? 'rgba(196,153,42,0.12)' : theme.card,
              border: activo ? `2px solid ${theme.gold}` : completo ? '1px solid rgba(196,153,42,0.45)' : `1px solid ${theme.border}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '16px', fontWeight: completo || activo ? 700 : 500, color: completo || activo ? 'var(--brand-on-bg)' : theme.textMuted,
            }}>
              {h}
              {completo && <MarcaDeHoyoAnotado enEsquina />}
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
