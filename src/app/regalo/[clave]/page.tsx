import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { regaloPorClave } from '@/lib/regalos'
import { RegaloRevelado } from '@/components/regalo/RegaloRevelado'

// Página personal: no se indexa.
export const metadata: Metadata = { title: 'Tu regalo · Golfers+', robots: { index: false, follow: false } }

export default async function RegaloPage({ params }: { params: Promise<{ clave: string }> }) {
  const { clave } = await params
  const regalo = regaloPorClave(clave)
  if (!regalo) notFound()

  return (
    <main
      data-regalo="pase"
      style={{
        background: 'var(--bg)', flex: '1 0 auto', display: 'flex', flexDirection: 'column',
        alignItems: 'center', padding: '28px 20px 40px',
      }}
    >
      <RegaloRevelado clave={clave} regalo={regalo} />
    </main>
  )
}
