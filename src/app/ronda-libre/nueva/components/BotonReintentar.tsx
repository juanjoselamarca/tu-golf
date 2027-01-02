'use client'

import { secundario } from './estilos'

/** «Reintentar» junto a un aviso de lectura que falló (la señal en cancha): 48 px de alto, todo el ancho (o `alLado` de su texto). */
export function BotonReintentar({ onReintentar, alLado, apagado }: { onReintentar: () => void; alLado?: boolean; apagado?: boolean }) {
  return (
    <button
      type="button"
      disabled={apagado}
      onClick={onReintentar}
      style={{
        ...secundario, flex: 'none', minHeight: '48px', fontWeight: 600, color: apagado ? 'var(--text-2)' : 'var(--text)',
        ...(apagado ? { cursor: 'default' } : null), ...(alLado ? { padding: '0 12px' } : { width: '100%' }),
      }}
    >
      Reintentar
    </button>
  )
}
