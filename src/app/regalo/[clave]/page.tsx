import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { altDeRegalo, regaloPorClave } from '@/lib/regalos'
import { HOME_LINKS } from '@/components/home/links'

// Página personal: no se indexa.
export const metadata: Metadata = { title: 'Tu regalo · Golfers+', robots: { index: false, follow: false } }

export default async function RegaloPage({ params }: { params: Promise<{ clave: string }> }) {
  const { clave } = await params
  const regalo = regaloPorClave(clave)
  if (!regalo) notFound()

  return (
    <main style={{
      background: 'var(--bg)', flex: '1 0 auto', display: 'flex', flexDirection: 'column',
      alignItems: 'center', padding: '24px 16px 40px',
    }}>
      <div style={{ width: '100%', maxWidth: '560px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- imagen estática 2:1 ya optimizada en webp */}
        <img
          src={regalo.imagen}
          alt={altDeRegalo(regalo)}
          width={1350}
          height={675}
          style={{ width: '100%', height: 'auto', aspectRatio: '2 / 1', borderRadius: '16px', display: 'block' }}
        />
        <p style={{ fontSize: '16px', lineHeight: 1.55, color: 'var(--text)', margin: 0 }}>
          {regalo.mensaje}
        </p>
        <Link href={HOME_LINKS.miGolf} style={{
          background: 'var(--brand)', color: 'var(--brand-dark)', fontWeight: 700, fontSize: '15px',
          borderRadius: '10px', minHeight: '48px', display: 'flex', alignItems: 'center',
          justifyContent: 'center', textDecoration: 'none',
        }}>
          Ir a Mi Golf
        </Link>
      </div>
    </main>
  )
}
