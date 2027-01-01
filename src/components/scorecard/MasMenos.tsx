// El «+» de una fila de la tabla: toca y se abre la tarjeta; abierta, «−». Decorativo: lo que hace lo dice el aria-label.
import { Minus, Plus } from '@/components/icons'

export function MasMenos({ abierta, color = 'var(--brand-on-bg)' }: { abierta: boolean; color?: string }) {
  return (
    <span aria-hidden="true" data-testid="mas-menos" data-abierta={abierta} style={{ display: 'inline-flex', justifyContent: 'flex-end', verticalAlign: '-3px', flexShrink: 0, color }}>
      {abierta ? <Minus size={18} /> : <Plus size={18} />}
    </span>
  )
}
