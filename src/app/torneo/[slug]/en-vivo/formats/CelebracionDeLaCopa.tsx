'use client'

// La copa decidida en vivo (diseño cerrado 10-dic, ESPEC.md §4; empate decidido por Juanjo el 10-dic): velo sobre la
// pantalla, el trofeo sube con un rebote leve dentro de un círculo con el tinte del ganador (dorado neutro si quedó
// empatada), un anillo que se expande y se desvanece, y después el texto. 6 s y se va. Una sola vez: la monta
// `CopaRyder` solo cuando la actualización la decide en vivo (nunca al abrir con la copa ya decidida) y nunca con
// movimiento reducido. No se puede tocar (pointer-events: none): no tapa nada después de irse.
//
// `FranjaDeLaCopa`: lo que queda fijo después, en lugar del GWI.

import { useEffect } from 'react'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA, ORO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { DURACION_COPA_MS } from '@/lib/en-vivo/transiciones'
import { Portal, Z_OVERLAY_BACKDROP } from '@/components/ui/Portal'
import { TrofeoDeLaCopa } from './TrofeoDeLaCopa'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"

/** Colores de la copa decidida: los del equipo que la ganó, o los dorados neutros si quedó empatada. */
function coloresDelResultado(resultado: LadoDeCopa | 'empate') {
  // Empate: el título grande en el oro de texto (≥3:1, texto grande); la franja en el texto normal (el oro de texto
  // sobre el tinte dorado da 4,39 en claro: no llega a AA a 16 px).
  if (resultado === 'empate') return { anillo: 'var(--trofeo)', circulo: ORO_DE_COPA.marca, franja: ORO_DE_COPA.marca, titulo: 'var(--brand-on-bg)', texto: 'var(--text)' }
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
  useEffect(() => {
    const t = setTimeout(onFin, DURACION_COPA_MS)
    return () => clearTimeout(t)
    // Una celebración por montaje: el tiempo no se reinicia con cada render del padre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const c = coloresDelResultado(resultado)
  const empate = resultado === 'empate'
  return (
    <Portal>
      <div
        role="status"
        data-testid="celebracion-de-la-copa"
        className="ev-copa"
        style={{
          position: 'fixed', inset: 0, zIndex: Z_OVERLAY_BACKDROP - 5, pointerEvents: 'none', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: '14px', background: 'var(--copa-velo)', fontFamily: SANS, color: 'var(--text)',
        }}
      >
        <div style={{ position: 'relative', width: '140px', height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div aria-hidden className="ev-copa-aro" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `3px solid ${c.anillo}` }} />
          <div aria-hidden style={{ position: 'absolute', inset: '18px', borderRadius: '50%', background: c.circulo }} />
          <div className="ev-copa-sube" style={{ position: 'relative' }}><TrofeoDeLaCopa tam={104} /></div>
        </div>
        <div className="ev-copa-texto" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', textAlign: 'center', padding: '0 16px' }}>
          <span style={{ fontSize: '30px', fontWeight: 700, lineHeight: 1.1, color: c.titulo }}>{empate ? 'Copa empatada' : lados[resultado].nombre}</span>
          {!empate && <span style={{ fontSize: '17px', fontWeight: 600 }}>gana la Copa Ryder</span>}
          <span className="num" style={{ fontSize: '15px', color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{marcador}</span>
        </div>
      </div>
    </Portal>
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
  const c = coloresDelResultado(resultado)
  const texto = textoVirtual ?? (resultado === 'empate' ? 'Copa empatada' : `${lados[resultado].nombre} ganó la copa`)
  return (
    <div data-testid="franja-de-la-copa" style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', boxSizing: 'border-box', padding: '8px 12px', borderRadius: '14px', background: c.franja }}>
      <TrofeoDeLaCopa tam={28} />
      <span style={{ fontSize: '16px', fontWeight: 700, lineHeight: 1.25, color: c.texto }}>{texto}</span>
    </div>
  )
}
