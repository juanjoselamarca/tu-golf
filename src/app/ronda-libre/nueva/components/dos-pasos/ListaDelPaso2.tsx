'use client'

import { Plus } from '@/components/icons'
import { FONT_SIZE } from '@/lib/font-size'
import type { JugadorDelPaso2 } from '../../hooks/usePasoDeJugadores'
import { FilaDelJugador } from './FilaDelJugador'

/** El rótulo de la columna: queda sobre las cajas del HCP (72 px, más el lápiz y su espacio). */
export function RotuloDelHcp() {
  return <div aria-hidden="true" style={{ width: 72, marginLeft: 'auto', marginRight: 32, paddingBottom: 4, textAlign: 'center', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--text-2)' }}>HCP</div>
}

interface Props {
  etiqueta: string
  jugadores: readonly JugadorDelPaso2[]
  /** Lugares por llenar de un equipo: cada uno es una fila que lleva a agregar. */
  huecos?: number
  neto: boolean
  hayTees: boolean
  nombreDelTee: (tee: string | null, genero: string | null) => string | null
  onAbrir: (id: string) => void
  onAgregar: () => void
}

/** Los jugadores de la ronda o los de un equipo. */
export function ListaDelPaso2({ etiqueta, jugadores, huecos = 0, neto, hayTees, nombreDelTee, onAbrir, onAgregar }: Props) {
  return (
    <ul aria-label={etiqueta} style={{ margin: 0, padding: 0, borderTop: '1px solid var(--border)' }}>
      {jugadores.map(j => (
        <FilaDelJugador key={j.id} jugador={j} neto={neto} nombreDelTee={nombreDelTee(j.tee, j.genero)} hayTees={hayTees} onAbrir={() => onAbrir(j.id)} />
      ))}
      {Array.from({ length: huecos }, (_, i) => (
        <li key={`hueco-${i}`} style={{ listStyle: 'none', borderBottom: '1px solid var(--border)' }}>
          <button
            type="button"
            onClick={onAgregar}
            style={{
              appearance: 'none', width: '100%', minHeight: 56, padding: '8px 0', border: 0, background: 'transparent', color: 'var(--text-2)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontFamily: 'inherit', fontSize: FONT_SIZE.body, textAlign: 'left',
            }}
          >
            Agregar jugador
            <span style={{ flex: 'none', width: 20, display: 'grid', placeItems: 'center' }}><Plus size={20} strokeWidth={1.75} aria-hidden="true" /></span>
          </button>
        </li>
      ))}
    </ul>
  )
}
