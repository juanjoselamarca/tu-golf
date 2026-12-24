import Link from 'next/link'
import { FONT_SIZE } from '@/lib/font-size'
import { TaigerWordmark } from '@/components/coach/TaigerWordmark'

// Chrome del coach (header + fondo). SIN auth: el middleware ya protege
// /coach (protectedRoutes en src/proxy.ts) y redirige a /login server-side
// antes de renderizar. El guard client-side anterior (getUser() + "Cargando...")
// era redundante y bloqueaba el render server-side — se eliminó.
export function CoachShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col grow shrink-0 [&>*]:w-full" style={{ background: 'var(--bg)' }}>
      <header style={{
        background: 'var(--bg)',
        borderBottom: '1px solid rgba(196,153,42,0.15)',
        padding: '14px 20px',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        position: 'sticky', top: 'var(--navbar-height)', zIndex: 40,
      }}>
        <span style={{ fontSize: FONT_SIZE.h2, color: 'var(--text)' }}>
          <TaigerWordmark />
        </span>
        {/* inline-flex + center: con el min-height global de 44px el texto quedaba arriba de la caja,
            desalineado del logo. */}
        <Link href="/dashboard" style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>
          ← Volver a Golfers+
        </Link>
      </header>
      {children}
    </div>
  )
}
