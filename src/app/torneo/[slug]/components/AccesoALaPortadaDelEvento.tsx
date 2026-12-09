import Link from 'next/link'
import { FOCO_VISIBLE } from '@/components/ui/button-classes'

/**
 * El acceso a la portada del evento desde el link suelto de uno de sus torneos (`/torneo/<slug>`): quien llega por ese
 * link ve el evento completo con un toque. Un link, no una redirección: el comité trabaja en esta ficha.
 * Lo muestra la ficha solo si la portada se puede compartir (`eventoDeLaFicha`).
 */
export function AccesoALaPortadaDelEvento({ href, nombre }: { href: string; nombre: string }) {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-2">
      <Link
        href={href}
        className={FOCO_VISIBLE}
        data-testid="ficha-acceso-portada-evento"
        // Área táctil de 44 px (uso en cancha, una mano); oro como texto = --brand-on-bg (contraste AA).
        style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', fontSize: '15px', fontWeight: 600, color: 'var(--brand-on-bg)', textDecoration: 'none' }}
      >
        Ver el evento {nombre} →
      </Link>
    </div>
  )
}
