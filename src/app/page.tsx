import type { Metadata } from 'next'
import '@/components/home/marketing.css'
import { clashDisplay } from '@/components/home/fonts'
import Hero from '@/components/home/Hero'
import TourPro from '@/components/home/TourPro'
import Organiza from '@/components/home/organiza/Organiza'
import TuGolf from '@/components/home/TuGolf'
import SesionDelInicio from '@/components/home/SesionDelInicio'
import { HOME } from '@/content/home'

/**
 * Home pública de Golfers+: tres bloques (qué es, con el 18 para jugar + widget PGA; organizar un torneo; tu golf +
 * cierre). Estática: el HTML se cachea en edge; hidratan la demo, el teléfono de organizar, el widget PGA y los CTA. Si el feed PGA cae, el widget no se muestra y el home queda
 * completo igual. Copy en src/content/home.ts.
 * Con sesión (todo en el cliente, el HTML sigue igual para todos): «Ir a Mi Golf» en vez de crear cuenta
 * (SesionDelInicio) y, si juega un torneo hoy, «Hoy juegas» arriba del hero (HoyJuegas).
 */
const TITLE = HOME.meta.title
const DESCRIPTION = HOME.meta.description

export const metadata: Metadata = {
  metadataBase: new URL('https://golfersplus.vercel.app'),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'es_CL',
    siteName: 'Golfers+',
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: '/home/og.jpg', width: 1200, height: 630, alt: 'Golfers+' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/home/og.jpg'],
  },
}

export default function Home() {
  return (
    <div className={`home-mkt ${clashDisplay.variable}`}>
      {/* Primero: marca la sesión antes de pintar los CTA (con sesión no se ofrece crear cuenta). */}
      <SesionDelInicio />
      <Hero />
      <TourPro />
      <Organiza />
      <TuGolf />
    </div>
  )
}
