'use client'

import { usePathname } from 'next/navigation'
import LegalLinks from './LegalLinks'

// Public entry pages only: inside the app the bottom nav takes the bottom and the legal links live at the end of /perfil.
const PUBLIC_PAGES = ['/', '/login', '/register', '/recuperar', '/terminos', '/privacidad', '/reembolsos']

/** Does the global footer go on this route? */
export function footerVisible(pathname: string): boolean {
  return PUBLIC_PAGES.includes(pathname.replace(/\/$/, '') || '/')
}

export default function GlobalFooter() {
  const pathname = usePathname() || ''
  if (!footerVisible(pathname)) return null

  return (
    // A signed-in user on / also has the fixed bottom nav: without this padding it covers the end of the footer.
    <footer style={{ background: 'var(--bg-surface)', paddingTop: '1px', paddingBottom: 'var(--bottom-nav-height)' }}>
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
