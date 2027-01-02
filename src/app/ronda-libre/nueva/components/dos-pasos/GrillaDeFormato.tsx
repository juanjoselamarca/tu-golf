'use client'

import { ChevronRight } from '@/components/icons'
import type { FormatoJuego } from '@/golf/core/rules'
import { JUEGOS_A_LA_VISTA, JUEGOS_EN_MAS, nombreDelJuego, type EleccionDeJuego } from '../pantalla/juegos'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { Seccion, botonDeTextoStyle } from '../pantalla/Seccion'
import { ayudaDe } from './ayudas'

interface Props {
  elegido: EleccionDeJuego
  /** Segunda línea de la cuarta celda: el juego de la Timba («La Colombiana»). */
  detalleDelElegido?: string
  conAyuda: boolean
  onFormato: (f: FormatoJuego) => void
  onMas: () => void
  /** Solo en los formatos que tienen guía (Timba y Skins). */
  onComoSeJuega?: () => void
}

/** El blanco es de 44 px, pero no agranda el renglón del título: aparecer no corre la grilla que se está tocando. */
const comoSeJuegaStyle = { ...botonDeTextoStyle, margin: '-12px 0 -8px' }

/**
 * Formato, en 2×2: los tres de casi todos y «Más». Con uno de «Más» elegido, la cuarta celda lo nombra y queda marcada: lo
 * elegido nunca está escondido. Tocarla abre siempre la lista.
 */
export function GrillaDeFormato({ elegido, detalleDelElegido, conAyuda, onFormato, onMas, onComoSeJuega }: Props) {
  const enMas = JUEGOS_EN_MAS.includes(elegido)
  const flecha = <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--text-2)' }} />
  return (
    <Seccion
      id="nueva-ronda-formato"
      titulo="Formato"
      accion={onComoSeJuega && <button type="button" onClick={onComoSeJuega} style={comoSeJuegaStyle}>Cómo se juega</button>}
    >
      <OpcionesEnFila<FormatoJuego | 'mas'>
        tituloId="nueva-ronda-formato"
        columnas={2}
        compacta
        opciones={[
          ...JUEGOS_A_LA_VISTA.map(f => ({ valor: f, texto: nombreDelJuego(f), detalle: ayudaDe(f, conAyuda) })),
          {
            valor: 'mas' as const,
            texto: enMas ? nombreDelJuego(elegido) : 'Más',
            detalle: enMas ? detalleDelElegido : ayudaDe('mas', conAyuda),
            marca: flecha,
          },
        ]}
        valor={enMas ? 'mas' : (elegido as FormatoJuego)}
        onElegir={v => (v === 'mas' ? onMas() : onFormato(v))}
      />
    </Seccion>
  )
}
