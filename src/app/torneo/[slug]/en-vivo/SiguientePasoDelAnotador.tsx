import Link from 'next/link'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { buttonClassName, FOCO_VISIBLE } from '@/components/ui/button-classes'
import type { SiguientePasoDelAnotador as Paso } from '@/lib/torneo/siguiente-del-anotador'

/**
 * Bajo la cabecera del evento, la acción principal de quien anota (`siguientePasoDelAnotador`): «Anotar P3 y P4»
 * directo a su tarjeta. Con varias, el mismo botón despliega una fila por tarjeta ahí mismo (un `<details>`: sin
 * pantalla intermedia ni JS). Arriba y sin desplazar: es lo primero que busca quien sale del scorer entre hoyos.
 */
export function SiguientePasoDelAnotador({ paso }: { paso: Paso }) {
  if (paso.tipo === 'anotar') {
    return (
      <Link
        href={paso.href}
        className={`${buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })} gap-2`}
        data-testid="en-vivo-siguiente-paso"
        data-tipo="anotar"
      >
        <span>{paso.etiqueta}</span>
        <ChevronRight size={20} aria-hidden="true" />
      </Link>
    )
  }
  return (
    <details className="group" data-testid="en-vivo-siguiente-paso" data-tipo="varias">
      <summary
        className={`${buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
      >
        <span>{paso.etiqueta}</span>
        <ChevronDown size={20} aria-hidden="true" className="transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: '0 16px', borderRadius: '16px', border: '1px solid var(--border-md)', background: 'var(--bg-surface)' }}>
        {paso.opciones.map((o, i) => (
          <li key={o.href} style={{ borderTop: i === 0 ? undefined : '1px solid var(--border)' }}>
            <Link
              href={o.href}
              className={FOCO_VISIBLE}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', minHeight: '52px', fontSize: '16px', fontWeight: 600, color: 'var(--text)', textDecoration: 'none' }}
            >
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{o.etiqueta}</span>
              <ChevronRight size={20} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--text-2)' }} />
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
