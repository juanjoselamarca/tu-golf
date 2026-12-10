/**
 * src/lib/torneo/colores-de-copa.ts
 *
 * FUENTE ÚNICA de los colores de cada lado de la copa (LB Open: Junior azul, Senior naranja). Solo tokens de
 * globals.css (`--copa-a*`, `--copa-b*`, `--copa-sobre-lado`, DESIGN.md §3), con su valor del tema claro y del oscuro:
 * ningún hex de equipo fuera de globals.css. La usan el leaderboard de la copa (`CopaRyder`), el anotador de la copa
 * y el panel del organizador.
 */

import type { LadoDeCopa } from '@/golf/formats/copa-match-play'

export interface ColoresDeUnLado {
  /** Fondo lleno del lado (marcador, chip ganado, anillo del avatar). */
  relleno: string
  /** Texto del lado sobre la superficie (nombres, estado del match). */
  texto: string
  /** Tinte suave de la fila del lado que va ganando. */
  tinte: string
  /** En vivo: panel del GWI del que no es favorito (casi blanco). */
  panel: string
  /** En vivo: panel del GWI del favorito y franja de la copa ganada. */
  favorito: string
  /** En vivo: media fila del que va arriba en juego y fila entera del ganador (criterios §B, .14). */
  marca: string
}

/** Tokens de cada equipo: relleno, texto sobre la superficie y tinte del que gana. */
export const EQUIPO_DE_COPA: Readonly<Record<LadoDeCopa, ColoresDeUnLado>> = {
  A: { relleno: 'var(--copa-a)', texto: 'var(--copa-a-texto)', tinte: 'var(--copa-a-tinte)', panel: 'var(--copa-a-panel)', favorito: 'var(--copa-a-favorito)', marca: 'var(--copa-a-marca)' },
  B: { relleno: 'var(--copa-b)', texto: 'var(--copa-b-texto)', tinte: 'var(--copa-b-tinte)', panel: 'var(--copa-b-panel)', favorito: 'var(--copa-b-favorito)', marca: 'var(--copa-b-marca)' },
}

/** Relleno de las tiras del marcador de la portada del evento: igual en claro y oscuro (contraste-medido-v2, 10-dic). */
export const TIRA_DE_COPA: Readonly<Record<LadoDeCopa, string>> = { A: 'var(--copa-a-tira)', B: 'var(--copa-b-tira)' }
/** El dorado neutro de la copa: match terminado empatado y copa empatada (no es de ningún equipo). */
export const ORO_DE_COPA = { marca: 'var(--oro-marca)' } as const

/** Texto sobre el relleno de cualquiera de los dos lados (AA en claro y oscuro). */
export const TEXTO_SOBRE_LADO = 'var(--copa-sobre-lado)'

/** Las casillas del duelo (tira de hoyos del match) con los colores de los dos lados (`ColoresDelDuelo`). */
export const COLORES_DEL_DUELO_DE_COPA = {
  a: { bg: EQUIPO_DE_COPA.A.relleno, fg: TEXTO_SOBRE_LADO },
  b: { bg: EQUIPO_DE_COPA.B.relleno, fg: TEXTO_SOBRE_LADO },
} as const
