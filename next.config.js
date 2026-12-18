const { PHASE_DEVELOPMENT_SERVER } = require('next/constants')
const { withWorkflow } = require('workflow/next')
const { esLoopback, prodSupabaseVars } = require('./scripts/lib/supabase-ref.mjs')

// Un Supabase local (`supabase start`, base de pruebas de los E2E) sirve por http en loopback; en prod queda vacío.
const supabaseLocal = (() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!esLoopback(url)) return ''
  const { origin, host } = new URL(url)
  return ` ${origin} ws://${host}`
})()

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Frame-Options',        value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy',        value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy',     value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-XSS-Protection',        value: '1; mode=block' },
  {
    key: 'Content-Security-Policy',
    // NOTE: 'unsafe-inline' is required by Next.js (inline styles, script injection).
    // 'unsafe-eval' is required for dev mode hot-reload. In production, Next.js still needs
    // 'unsafe-inline' for its own runtime. A nonce-based CSP via middleware would be the
    // proper fix, but requires significant refactoring of Next.js internals.
    // 'strict-dynamic' is NOT added because it conflicts with Next.js script loading.
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://us-assets.i.posthog.com",
      "script-src-elem 'self' 'unsafe-inline' https://us-assets.i.posthog.com",
      "style-src 'self' 'unsafe-inline'",
      // Supabase Storage sirve imágenes públicas desde
      // `https://<project-ref>.supabase.co/storage/v1/object/public/...`
      // (bucket `tournament-covers`, avatares futuros, etc.). Sin este whitelist
      // el browser bloquea las <img> por CSP y muestra icono de imagen rota
      // (inbox 99500ba6 + 35f4ee89, may 27).
      "img-src 'self' data: blob: https://images.unsplash.com https://flagcdn.com https://lh3.googleusercontent.com https://*.supabase.co",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.anthropic.com https://site.api.espn.com https://us.i.posthog.com https://us-assets.i.posthog.com" + supabaseLocal,
      "font-src 'self' data:",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  },
]

const nextConfig = {
  compress: true,
  // scripts/test-db/e2e-local.mjs compila y sirve aparte, para que un `npm run build` no le pise el build.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  ...(process.env.NEXT_DIST_DIR && { typescript: { tsconfigPath: 'tsconfig.e2e.json' } }),
  // Instant Navigations (Next.js 16.3): prefetch del shell (layout, nav,
  // skeletons) antes del click + streaming del contenido dinámico.
  // TODO: habilitar cacheComponents + partialPrefetching cuando se migre
  // `export const dynamic = 'force-dynamic'` a `use cache` en cada ruta.
  // Requiere sesión dedicada — son ~30+ rutas con force-dynamic.
  // cacheComponents: true,
  // partialPrefetching: true,
  experimental: {
    // Cache del router client-side: al volver a una página ya visitada (ej.
    // dashboard → perfil → dashboard, o tab-switch desde otra app), Next muestra
    // el RSC payload cacheado al instante y lo revalida en background. Sin esto
    // cada navegación re-ejecuta auth + queries + render (~500ms-1s).
    // dynamic: páginas force-dynamic (dashboard, perfil, etc.)
    // static: páginas estáticas (landing, tarjeta pública, etc.)
    staleTimes: {
      dynamic: 180,  // 3 minutos — datos frescos pero navegación instantánea
      static: 300,   // 5 minutos — contenido estático cambia poco
    },
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }]
  },
  async redirects() {
    // El landing vivió en /home-v2 durante el preview (Fase 1-5). Tras el swap a
    // `/` (Fase 6) esa ruta ya no existe: redirigimos permanente para que viejos
    // links del preview no caigan en 404 y Google no vea contenido duplicado.
    return [
      { source: '/home-v2', destination: '/', permanent: true },
      // El Modo TV se eliminó (Juanjo 10-dic-2026). Un link viejo a /torneo/<slug>/tv cae en el en vivo del torneo,
      // nunca en un 404. Temporal (307): el navegador no lo guarda para siempre.
      { source: '/torneo/:slug/tv', destination: '/torneo/:slug/en-vivo', permanent: false },
    ]
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'flagcdn.com' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      // Supabase Storage: portadas de torneos y futuros buckets públicos
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
  },
}

module.exports = withWorkflow(phase => {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    const prod = prodSupabaseVars(process.env)
    if (prod.length) throw new Error(`next dev no se conecta a la base de prod (${prod.join(', ')}). Levanta la local: npm run db:local`)
  }
  return nextConfig
})
