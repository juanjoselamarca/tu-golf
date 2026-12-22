// Atajos al pie del Resumen: tus estadísticas y pedirle un análisis a tAIger+.
import Link from 'next/link'
import { ChartColumn, MessageSquare } from '@/components/icons'
import { Chevron, SECCION } from './piezas'

const ENLACES = [
  { href: '/perfil/stats', texto: 'Estadísticas', Icono: ChartColumn },
  { href: '/coach', texto: 'Pedir análisis a tAIger+', Icono: MessageSquare },
]

export function EnlacesResumen() {
  return (
    <nav aria-label="Más de tu juego" style={SECCION}>
      {ENLACES.map(({ href, texto, Icono }) => (
        <Link
          key={href}
          href={href}
          style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, textDecoration: 'none', borderTop: '1px solid var(--surface-border)', color: 'var(--text)', fontSize: 16, fontWeight: 500 }}
        >
          <Icono aria-hidden size={20} strokeWidth={1.75} style={{ color: 'var(--text-2)', flex: 'none' }} />
          <span style={{ flex: 1 }}>{texto}</span>
          <Chevron />
        </Link>
      ))}
    </nav>
  )
}
