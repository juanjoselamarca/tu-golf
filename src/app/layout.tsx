import type { Metadata, Viewport } from 'next'
import './fonts'
import './globals.css'
import Navbar from '@/components/Navbar'
import GlobalFooter from '@/components/GlobalFooter'
import { ToastContainer } from '@/hooks/useToast'
import { PWAInstallBanner } from '@/components/PWAInstallBanner'
import { LiveBadge } from '@/components/ui/LiveBadge'
import { SystemStatusBanner } from '@/components/SystemStatusBanner'
import { PostHogProvider } from '@/components/PostHogProvider'
import { OfflineBanner } from '@/components/OfflineBanner'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { AuthProvider } from '@/contexts/AuthContext'
import { ThemeMetaColor } from '@/components/ThemeMetaColor'
import FedegolfSync from '@/components/FedegolfSync'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'

export const metadata: Metadata = {
  title: 'Golfers+ — Tu golf, potenciado por IA',
  description: 'La única plataforma en español que convierte los datos de tu golf en trabajo mental específico. Scoring en vivo, análisis estadístico y coaching IA.',
  keywords: ['golf', 'golfers plus', 'scoring golf', 'handicap', 'torneos amateur', 'coach golf IA', 'chile', 'tAIger'],
  openGraph: {
    title: 'Golfers+ — Tu golf, potenciado por IA',
    description: 'Scoring en vivo, coach IA con psicologia deportiva y leaderboard interactivo. Gratis.',
    url: process.env.NEXT_PUBLIC_SITE_URL || 'https://golfersplus.vercel.app',
    siteName: 'Golfers+',
    locale: 'es_CL',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Golfers+ — Tu golf, potenciado por IA',
    description: 'Scoring en vivo, coach IA y leaderboard interactivo.',
  },
  // M13: PWA-ready
  applicationName: 'Golfers+',
  appleWebApp: {
    capable:         true,
    // Not black-translucent: Apple deprecated it and Home Screen web apps do not support content under the status bar;
    // since iOS 27 the system blurs that band and it reaches the top of the Navbar (WebKit bugs 317153 and 325807).
    statusBarStyle:  'default',
    title:           'Golfers+',
  },
  formatDetection: { telephone: false },
}

// viewport-fit=cover: without it iOS reports every env(safe-area-inset-*) as 0 and the bars sit under the notch and
// the home indicator. Declared here and not as a <meta> so Next does not render a second, default viewport tag.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem('golfers-theme');var t=(s==='dark')?'dark':'light';document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','light');}})();`,
          }}
        />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="theme-color" content="#fafaf7" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icon-192.svg" />
      </head>
      <body>
        <ThemeProvider>
          <ThemeMetaColor />
          <AuthProvider>
            <PostHogProvider>
              <OfflineBanner />
              <SystemStatusBanner />
              <Navbar />
              <ToastContainer />
              <PWAInstallBanner />
              {/* LiveBadge: pill inline bajo la topbar — NO renderiza si no hay ronda
                  activa. Reemplaza LiveRoundIndicator (floating que pisaba 14 pantallas).
                  Audit P1. El wrapper de padding vive dentro del componente para que
                  cuando no hay ronda activa no quede una franja vacía bajo la navbar. */}
              <LiveBadge />
              <FedegolfSync />
              <main className="min-h-screen">{children}</main>
              <GlobalFooter />
            </PostHogProvider>
          </AuthProvider>
        </ThemeProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}
