'use client'

import { usePathname } from 'next/navigation'
import LegalLinks from './LegalLinks'

// Oculta el footer en rutas full-screen donde estorba la UX
// (chat del coach: input fijo en bottom + scroll de mensajes).
const HIDDEN_PREFIXES = ['/coach/sesion', '/planes']
// Los scorers ocupan la pantalla entera: con el footer debajo, un swipe en la cancha bajaba la página hasta los
// links legales (revisión Fable 27-nov). `/ronda-libre/<c>/score`, `/ronda-libre/<c>/score-grupo`, `/torneo/<s>/score`.
const SCORER = /^\/(ronda-libre|torneo)\/[^/]+\/score(-grupo)?\/?$/

/** ¿Va el footer global en esta ruta? */
export function footerVisible(pathname: string): boolean {
  return !HIDDEN_PREFIXES.some(p => pathname.startsWith(p)) && !SCORER.test(pathname)
}

export default function GlobalFooter() {
  const pathname = usePathname() || ''
  if (!footerVisible(pathname)) return null

  return (
    <footer style={{ background: 'var(--bg-surface)', paddingTop: '1px' }}>
      <div style={{ height: '1px', background: 'var(--border)' }} />
      <div className="py-10 text-center">
        <p className="font-display text-xl mb-2">
          <span style={{ color: 'var(--text)' }}>Golfers</span>
          <span style={{ color: 'var(--brand-on-bg)' }}>+</span>
        </p>
        <p style={{ color: 'var(--text-2)', fontSize: '14px' }}>
          © {new Date().getFullYear()} Golfers+ · Diseñado para el golf amateur en Latinoamérica
        </p>
        <LegalLinks />
      </div>
    </footer>
  )
}
