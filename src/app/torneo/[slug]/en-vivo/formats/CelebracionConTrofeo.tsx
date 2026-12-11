'use client'

// La celebración con trofeo del en vivo (diseño cerrado 10-dic, ESPEC.md §4), compartida por la copa Ryder
// (`CelebracionDeLaCopa`) y el campeón del Padre-Hijo: velo sobre la pantalla, el trofeo sube con un rebote leve
// dentro de un círculo con el tinte del resultado, un anillo que se expande y se desvanece, y después el texto. 6 s y
// se va. Quien la monta decide cuándo (una sola vez, solo en vivo, nunca con movimiento reducido). No se puede tocar
// (pointer-events: none): no tapa nada después de irse.
//
// `FranjaConTrofeo`: lo que queda fijo después, con la copa chica.

import { useEffect } from 'react'
import { ORO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { DURACION_COPA_MS } from '@/lib/en-vivo/transiciones'
import { Portal, Z_OVERLAY_BACKDROP } from '@/components/ui/Portal'
import { TrofeoDeLaCopa } from './TrofeoDeLaCopa'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"

export interface ColoresDelTrofeo {
  /** Anillo que se expande. */
  anillo: string
  /** Círculo detrás del trofeo. */
  circulo: string
  /** Fondo de la franja fija. */
  franja: string
  /** Título grande de la celebración. */
  titulo: string
  /** Texto de la franja. */
  texto: string
}

/**
 * Los dorados neutros (copa empatada, campeón del Padre-Hijo): el título grande en el oro de texto (≥3:1, texto
 * grande); la franja en el texto normal (el oro de texto sobre el tinte dorado da 4,39 en claro: no llega a AA a 16 px).
 */
export const COLORES_DORADOS: ColoresDelTrofeo = {
  anillo: 'var(--trofeo)', circulo: ORO_DE_COPA.marca, franja: ORO_DE_COPA.marca, titulo: 'var(--brand-on-bg)', texto: 'var(--text)',
}

export function CelebracionConTrofeo({ testId, titulo, subtitulo, linea, colores, onFin }: {
  testId: string
  /** El nombre grande (equipo o pareja). */
  titulo: string
  /** «gana la Copa Ryder», «Campeones»; null = sin línea. */
  subtitulo: string | null
  /** El resultado chico: «4 a 3», «neto −6». */
  linea: string
  colores: ColoresDelTrofeo
  onFin: () => void
}) {
  useEffect(() => {
    const t = setTimeout(onFin, DURACION_COPA_MS)
    return () => clearTimeout(t)
    // Una celebración por montaje: el tiempo no se reinicia con cada render del padre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <Portal>
      <div
        role="status"
        data-testid={testId}
        className="ev-copa"
        style={{
          position: 'fixed', inset: 0, zIndex: Z_OVERLAY_BACKDROP - 5, pointerEvents: 'none', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: '14px', background: 'var(--copa-velo)', fontFamily: SANS, color: 'var(--text)',
        }}
      >
        <div style={{ position: 'relative', width: '140px', height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div aria-hidden className="ev-copa-aro" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `3px solid ${colores.anillo}` }} />
          <div aria-hidden style={{ position: 'absolute', inset: '18px', borderRadius: '50%', background: colores.circulo }} />
          <div className="ev-copa-sube" style={{ position: 'relative' }}><TrofeoDeLaCopa tam={104} /></div>
        </div>
        <div className="ev-copa-texto" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', textAlign: 'center', padding: '0 16px' }}>
          <span style={{ fontSize: '30px', fontWeight: 700, lineHeight: 1.1, color: colores.titulo }}>{titulo}</span>
          {subtitulo && <span style={{ fontSize: '17px', fontWeight: 600 }}>{subtitulo}</span>}
          <span className="num" style={{ fontSize: '15px', color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{linea}</span>
        </div>
      </div>
    </Portal>
  )
}

/** La franja fija del resultado: la copa chica y el texto sobre el tinte del resultado. */
export function FranjaConTrofeo({ testId, texto, colores }: { testId: string; texto: string; colores: ColoresDelTrofeo }) {
  return (
    <div data-testid={testId} style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', boxSizing: 'border-box', padding: '8px 12px', borderRadius: '14px', background: colores.franja }}>
      <TrofeoDeLaCopa tam={28} />
      <span style={{ fontSize: '16px', fontWeight: 700, lineHeight: 1.25, color: colores.texto }}>{texto}</span>
    </div>
  )
}
