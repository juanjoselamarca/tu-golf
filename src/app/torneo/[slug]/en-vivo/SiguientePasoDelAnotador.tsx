import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { buttonClassName } from '@/components/ui/button-classes'
import type { SiguientePasoDelAnotador as Paso } from '@/lib/torneo/siguiente-del-anotador'

/**
 * Bajo la cabecera del evento, para quien anota (`siguientePasoDelAnotador`): su siguiente tarjeta como acción
 * principal («Anotar P3 y P4»), o «Volver al evento» si acaba de finalizar la última. Arriba y sin desplazar: es lo
 * primero que busca quien sale del scorer entre hoyos (simulación LB Open 8-dic).
 */
export function SiguientePasoDelAnotador({ paso }: { paso: Paso }) {
  // Anotar y elegir qué anotar son la acción principal; volver al evento, la secundaria.
  const anotar = paso.tipo !== 'volver'
  return (
    <Link
      href={paso.href}
      className={`${buttonClassName({ variant: anotar ? 'commit' : 'nav', size: 'lg', fullWidth: true })} gap-2`}
      data-testid="en-vivo-siguiente-paso"
      data-tipo={paso.tipo}
    >
      {!anotar && <ChevronLeft size={20} aria-hidden="true" />}
      <span>{paso.etiqueta}</span>
      {anotar && <ChevronRight size={20} aria-hidden="true" />}
    </Link>
  )
}
