import { CircleCheck } from 'lucide-react'

export const TEXTO_TARJETA_REGISTRADA = 'Listo, la tarjeta quedó registrada.'

/**
 * Al llegar al en vivo desde «Finalizar» (`?tarjeta=`): confirma en una línea que la tarjeta quedó registrada, sin pasos
 * extra. Antes la app saltaba directo a la tabla y el anotador no sabía si se había guardado (simulación LB 9-dic).
 * `role="status"`: el lector lo anuncia sin robar el foco.
 */
export function TarjetaRegistrada() {
  return (
    <p
      role="status"
      data-testid="en-vivo-tarjeta-registrada"
      style={{
        display: 'flex', alignItems: 'center', gap: '8px', margin: 0, padding: '12px 14px', borderRadius: '12px',
        background: 'var(--bg-surface)', border: '1px solid var(--border)',
        fontSize: '15px', fontWeight: 600, lineHeight: 1.35, color: 'var(--text)',
      }}
    >
      <CircleCheck size={20} strokeWidth={2.25} aria-hidden="true" style={{ color: 'var(--status-live-fg)', flexShrink: 0 }} />
      {TEXTO_TARJETA_REGISTRADA}
    </p>
  )
}
