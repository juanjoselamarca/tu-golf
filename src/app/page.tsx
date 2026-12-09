import type { Metadata } from 'next'
import '@/components/home/marketing.css'
import { clashDisplay } from '@/components/home/fonts'
import Hero from '@/components/home/Hero'
import TourPro from '@/components/home/TourPro'
import Torneos from '@/components/home/Torneos'
import TuGolf from '@/components/home/TuGolf'
import { HOME } from '@/content/home'

/**
 * Home pública de Golfers+: tres bloques (qué es + widget PGA, torneos en vivo,
 * tu golf + cierre). Estática: el HTML se cachea en edge; solo el widget PGA y
 * los CTA hidratan. Si el feed PGA cae, el widget no se muestra y el home queda
 * completo igual. Copy en src/content/home.ts.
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
      <Hero />
      <TourPro />
      <Torneos />
      <TuGolf />
    </div>
  )
}
