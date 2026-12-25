'use client'

import { HojaDelScorer } from '@/components/ronda/HojaDelScorer'
import type { CandidatoAlCambio } from '../hooks/cambioDeJugadores'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  /** El jugador tocado en su tarjeta. */
  jugador: { id: string; nombre: string }
  /** «match» o «pareja»: para decir dónde juega cada candidato. */
  noun: string
  candidatos: CandidatoAlCambio[]
  guardando: boolean
  onElegir: (c: CandidatoAlCambio) => void
  onCerrar: () => void
}

/**
 * Hoja «Cambiar a <Nombre> por…»: los de su mismo equipo en otros matches (con el match en que juega cada uno) y los
 * sin match. Un toque y quedan intercambiados (segundo toque del cambio; el primero fue sobre el nombre en la tarjeta).
 */
export function CambiarJugadorSheet({ jugador, noun, candidatos, guardando, onElegir, onCerrar }: Props) {
  const conGrupo = candidatos.filter((c) => c.grupoId)
  const sinGrupo = candidatos.filter((c) => !c.grupoId)
  const fila = (c: CandidatoAlCambio) => (
    <li key={c.id}>
      <button
        type="button"
        disabled={guardando}
        aria-busy={guardando}
        onClick={() => onElegir(c)}
        style={{
          width: '100%', minHeight: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          padding: '8px 4px', background: 'transparent', border: 'none', borderTop: '1px solid var(--border)',
          color: 'var(--text)', fontSize: FONT_SIZE.body, textAlign: 'left', cursor: guardando ? 'wait' : 'pointer', opacity: guardando ? 0.6 : 1,
          touchAction: 'manipulation',
        }}
      >
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{c.nombre}</span>
        <span style={{ flexShrink: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{c.grupo ?? `Sin ${noun}`}</span>
      </button>
    </li>
  )
  const titulo = (t: string) => (
    <h3 style={{ margin: '12px 0 4px', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--text-2)' }}>{t}</h3>
  )
  return (
    <HojaDelScorer titulo={`Cambiar a ${jugador.nombre} por…`} detalle="Quedan intercambiados: cada uno toma el lugar del otro." onCerrar={onCerrar} conCerrar fondoTestId="cambiar-jugador-fondo">
      {candidatos.length === 0 ? (
        <p style={{ margin: '8px 0 16px', fontSize: FONT_SIZE.body, color: 'var(--text-2)' }}>No hay otro jugador con quien cambiarlo.</p>
      ) : (
        <div style={{ maxHeight: '55vh', overflowY: 'auto' }}>
          {conGrupo.length > 0 && <>{titulo(`En otro ${noun}`)}<ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{conGrupo.map(fila)}</ul></>}
          {sinGrupo.length > 0 && <>{titulo(`Sin ${noun}`)}<ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{sinGrupo.map(fila)}</ul></>}
        </div>
      )}
    </HojaDelScorer>
  )
}
