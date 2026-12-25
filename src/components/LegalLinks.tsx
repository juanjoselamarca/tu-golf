import { FONT_SIZE } from '@/lib/font-size'
import Link from 'next/link'

const LEGAL_PAGES = [
  { href: '/terminos', label: 'Términos y Condiciones' },
  { href: '/privacidad', label: 'Privacidad' },
  { href: '/reembolsos', label: 'Reembolsos' },
]

export default function LegalLinks() {
  return (
    <nav aria-label="Legal" style={{ display: 'flex', justifyContent: 'center', columnGap: 16, flexWrap: 'wrap' }}>
      {LEGAL_PAGES.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          style={{
            color: 'var(--text-2)', fontSize: FONT_SIZE.caption, textDecoration: 'none',
            minHeight: 44, display: 'inline-flex', alignItems: 'center',
          }}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
