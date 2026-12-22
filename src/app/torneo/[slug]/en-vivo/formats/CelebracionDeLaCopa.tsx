'use client'

// La copa decidida en vivo (diseño cerrado 10-dic, ESPEC.md §4; empate decidido por Juanjo el 10-dic): la celebración
// con trofeo (`CelebracionConTrofeo`) con el tinte del ganador, o dorada neutra si quedó empatada. Una sola vez: la
// monta `CopaRyder` solo cuando la actualización la decide en vivo (nunca al abrir con la copa ya decidida) y nunca
// con movimiento reducido.
//
// `FranjaDeLaCopa`: lo que queda fijo después, en lugar del GWI.

import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { CelebracionConTrofeo, COLORES_DORADOS, FranjaConTrofeo, type ColoresDelTrofeo } from './CelebracionConTrofeo'

/** Colores de la copa decidida: los del equipo que la ganó, o los dorados neutros si quedó empatada. */
function coloresDelResultado(resultado: LadoDeCopa | 'empate'): ColoresDelTrofeo {
  if (resultado === 'empate') return COLORES_DORADOS
  const e = EQUIPO_DE_COPA[resultado]
  return { anillo: e.relleno, circulo: e.favorito, franja: e.favorito, titulo: e.texto, texto: e.texto }
}

export function CelebracionDeLaCopa({ resultado, lados, marcador, onFin }: {
  resultado: LadoDeCopa | 'empate'
  lados: Record<LadoDeCopa, LadoDeLaCopa>
  /** «4 a 3», «3½ a 3½» (`puntosDeCopa`). */
  marcador: string
  onFin: () => void
}) {
  const empate = resultado === 'empate'
  return (
    <CelebracionConTrofeo
      testId="celebracion-de-la-copa"
      titulo={empate ? 'Copa empatada' : lados[resultado].nombre}
      subtitulo={empate ? null : 'gana la Copa Ryder'}
      linea={marcador}
      colores={coloresDelResultado(resultado)}
      onFin={onFin}
    />
  )
}

/**
 * La franja fija de la copa decidida (reemplaza al GWI): la copa chica y «Senior ganó la copa» / «Copa empatada»
 * sobre el tinte del resultado. Con las tarjetas por cerrar (virtual) dice el titular de prod (`textoVirtual`).
 */
export function FranjaDeLaCopa({ resultado, lados, textoVirtual }: {
  resultado: LadoDeCopa | 'empate'
  lados: Record<LadoDeCopa, LadoDeLaCopa>
  /** Titular de prod mientras la copa es virtual («Senior gana · falta cerrar tarjetas»); null si es oficial. */
  textoVirtual: string | null
}) {
  const texto = textoVirtual ?? (resultado === 'empate' ? 'Copa empatada' : `${lados[resultado].nombre} ganó la copa`)
  return <FranjaConTrofeo testId="franja-de-la-copa" texto={texto} colores={coloresDelResultado(resultado)} />
}
