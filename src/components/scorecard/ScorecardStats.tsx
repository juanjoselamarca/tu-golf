/**
 * Franja de conteo de la tarjeta (Eagles · Birdies · Pares · Bogeys · Doble+).
 * Extraída de Scorecard.tsx ("el que toca, ordena", 9-dic-2026). El conteo sale de la
 * fuente única `contarResultadosDeTarjeta` (src/golf/stats/conteo-de-tarjeta.ts).
 */

import { scoreFgVar } from '@/lib/score-tokens'
import { contarResultadosDeTarjeta, type ConteoDeTarjeta } from '@/golf/stats/conteo-de-tarjeta'
import { K, MONO, SANS } from './tokens'

export interface HoyoDeLaTarjeta {
  score: number | null
  par: number | null
}

export default function ScorecardStats({ hoyos, wide }: { hoyos: HoyoDeLaTarjeta[]; wide: boolean }) {
  const c = contarResultadosDeTarjeta(hoyos.map(h => h.score), hoyos.map(h => h.par))
  const hasUnknownPar = hoyos.some(h => h.par == null)

  // H09: mostrar SIEMPRE Eagles + Birdies aunque sean 0, como referencia de
  // la ronda. Antes solo se mostraban los "malos" (bogeys, dobles) cuando
  // había 0 birdies/eagles → el scorecard se veía sesgado a negativo.
  // Cuando hay pares desconocidos, las stats son parciales → asterisco.
  const asterisk = hasUnknownPar ? '*' : ''

  return (
    <div style={{ borderTop: `1px solid ${K.line}`, background: K.bgH, padding: wide ? '10px 20px' : '8px 14px' }}>
      <FranjaDeConteo conteo={c} asterisco={asterisk} wide={wide} />

      {/* Nota honestidad: pares no confirmados */}
      {hasUnknownPar && (
        <div style={{
          marginTop: 6, paddingTop: 6, borderTop: `1px solid ${K.line}`,
          fontSize: wide ? 10 : 9, color: K.tm, textAlign: 'center', fontFamily: SANS,
        }}>
          * Pares por hoyo no confirmados. Edita la cancha para completar el análisis.
        </div>
      )}
    </div>
  )
}

/**
 * La fila Eagles · Birdies · Pares · Bogeys · Doble+ de un conteo ya hecho
 * (`contarResultadosDeTarjeta`). La usan la tarjeta y la última ronda de Mi Golf.
 * `legible`: a 14 px y los números en el color de texto (Mi Golf, DESIGN.md §13: los colores de
 * resultado viven solo en `ScoreSymbol`); sin él, el aspecto de siempre de la tarjeta.
 */
export function FranjaDeConteo({ conteo: c, asterisco = '', wide = false, legible = false }: {
  conteo: ConteoDeTarjeta
  asterisco?: string
  wide?: boolean
  legible?: boolean
}) {
  const items: { l: string; n: number; c: string }[] = [
    // Texto → scoreFgVar (por tema): los hex Garmin como texto daban 2.7:1 (eagle) y
    // 3.5:1 (doble) sobre la tarjeta oscura, y el celeste 2.4:1 sobre la clara.
    { l: `Eagles${asterisco}`, n: c.eagles, c: c.eagles > 0 ? scoreFgVar(-2) : K.tm },
    { l: `Birdies${asterisco}`, n: c.birdies, c: c.birdies > 0 ? scoreFgVar(-1) : K.tm },
    { l: `Pares${asterisco}`, n: c.pars, c: K.ts },
    { l: `Bogeys${asterisco}`, n: c.bogeys, c: c.bogeys > 0 ? scoreFgVar(1) : K.tm },
    { l: `Doble+${asterisco}`, n: c.doubles, c: c.doubles > 0 ? scoreFgVar(2) : K.tm },
  ]
  if (legible) {
    return (
      <div style={{ display: 'flex', justifyContent: 'space-around', gap: 4, fontFamily: SANS }}>
        {items.map(i => (
          <span key={i.l} style={{ fontSize: 14, color: K.ts, whiteSpace: 'nowrap' }}>
            <b style={{ fontWeight: 700, color: K.tp }} className="num">{i.n}</b> {i.l}
          </span>
        ))}
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', justifyContent: 'center', gap: wide ? 16 : 12, flexWrap: 'wrap' }}>
      {items.map(i => (
        <div key={i.l} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <span style={{ fontSize: wide ? 13 : 12, fontWeight: 700, color: i.c, fontFamily: MONO }}>{i.n}</span>
          <span style={{ fontSize: wide ? 11 : 10, color: K.ts }}>{i.l}</span>
        </div>
      ))}
    </div>
  )
}
