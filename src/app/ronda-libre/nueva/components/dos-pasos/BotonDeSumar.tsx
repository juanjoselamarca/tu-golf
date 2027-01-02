'use client'

import { Plus } from '@/components/icons'
import { secundario } from '../estilos'

/** «+ Agregar jugador», «+ Agregar equipo»: el botón que suma algo a la lista de arriba. */
export function BotonDeSumar({ texto, onSumar }: { texto: string; onSumar: () => void }) {
  return (
    <button
      type="button"
      onClick={onSumar}
      style={{
        ...secundario, flex: 'none', width: '100%', minHeight: 48, padding: '8px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        color: 'var(--text)', fontWeight: 600,
      }}
    >
      <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
      {texto}
    </button>
  )
}
