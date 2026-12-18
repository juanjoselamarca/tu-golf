import type { ReactNode } from 'react'

/**
 * El error de la inscripción (`role="alert"`), una sola pieza para los tres lugares donde aparece: arriba sin torneo,
 * dentro del pie «Inscribirme» y sobre el botón del invitado. Siempre junto a la acción que lo provocó, a la vista.
 */
export function AvisoDeError({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      style={{
        background: 'var(--status-closed-bg)',
        borderRadius: 12,
        padding: '12px 14px',
        marginBottom: 12,
        color: 'var(--status-closed-fg)',
        fontSize: 14,
        lineHeight: 1.4,
      }}
    >
      {children}
    </div>
  )
}
