'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { esRutaDeNuevaRonda, esRutaDeScoring, isEventRoute } from '@/lib/rutas'
import { LOGO_GOLFERS } from '@/lib/constants'
import { esIOS } from '@/lib/platform'
import { BOTTOM_ANCHOR_ATTR } from '@/hooks/useBottomAnchors'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * Evento con el que cualquier pantalla pide abrir ESTE banner con una línea de
 * contexto (ej. "Seguir" una ronda en iPhone sin la app instalada). El camino
 * de instalación en iOS vive acá y en ningún otro aviso — nunca dos a la vez.
 */
export const PWA_INSTALL_REQUEST_EVENT = 'golfers:pwa-install'

/** What that line of context says: the title names what is followed, the reason why the app is needed. */
export interface PwaInstallRequest {
  title: string
  reason: string
}

export function requestPwaInstall(request: PwaInstallRequest): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(PWA_INSTALL_REQUEST_EVENT, { detail: request }))
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(display-mode: standalone)').matches
    || (window.navigator as unknown as { standalone?: boolean }).standalone === true
}

const detectIOS = esIOS

const CAME_FOR_AN_EVENT_KEY = 'pwa-banner-event-visit'

// Someone who opens an event link came to watch it: no automatic install sheet in that tab, reloads included.
function cameForAnEvent(): boolean {
  try {
    if (isEventRoute(window.location.pathname)) sessionStorage.setItem(CAME_FOR_AN_EVENT_KEY, '1')
    return sessionStorage.getItem(CAME_FOR_AN_EVENT_KEY) === '1'
  } catch {
    return isEventRoute(window.location.pathname)
  }
}

export function PWAInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [showBanner, setShowBanner] = useState(false)
  // Sólo se leen en el browser y el banner rinde null hasta que algo lo abre:
  // sin desajuste de hidratación ni setState dentro del efecto.
  const [isIOS] = useState(detectIOS)
  const [isStandalone] = useState(detectStandalone)
  const [request, setRequest] = useState<PwaInstallRequest | null>(null)
  const pathname = usePathname()

  useEffect(() => {
    // Service worker solo en producción: en `next dev` los archivos de /_next/static no llevan el hash del contenido y
    // el SW (caché primero) serviría JS viejo sin avisar. En dev se da de baja el que haya quedado.
    if ('serviceWorker' in navigator) {
      if (process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {})
      else navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister())).catch(() => {})
    }

    const standalone = detectStandalone()
    const ios = detectIOS()

    // Pedido explícito de otra pantalla: se muestra aunque se haya descartado antes.
    const onRequest = (e: Event) => {
      if (standalone) return
      setRequest((e as CustomEvent<PwaInstallRequest | undefined>).detail ?? null)
      setShowBanner(true)
    }
    window.addEventListener(PWA_INSTALL_REQUEST_EVENT, onRequest)

    if (standalone) return () => window.removeEventListener(PWA_INSTALL_REQUEST_EVENT, onRequest)

    // Check if dismissed recently
    const dismissed = localStorage.getItem('pwa-banner-dismissed')
    const recentlyDismissed = dismissed != null && Date.now() - parseInt(dismissed) < 7 * 24 * 60 * 60 * 1000 // 7 days
    const autoShow = !recentlyDismissed && !cameForAnEvent()

    // Android/Chrome install prompt
    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
      if (autoShow) setShowBanner(true)
    }
    window.addEventListener('beforeinstallprompt', handler)

    // Show banner for iOS after 3 seconds (no native prompt)
    let timer: ReturnType<typeof setTimeout> | null = null
    if (ios && autoShow) {
      timer = setTimeout(() => setShowBanner(true), 3000)
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      window.removeEventListener(PWA_INSTALL_REQUEST_EVENT, onRequest)
      if (timer) clearTimeout(timer)
    }
  }, [])

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') {
        setShowBanner(false)
      }
      setDeferredPrompt(null)
    }
  }

  const handleDismiss = () => {
    setShowBanner(false)
    setRequest(null)
    localStorage.setItem('pwa-banner-dismissed', String(Date.now()))
  }

  if (!showBanner || isStandalone) return null
  // En el scorer el banner AUTOMÁTICO tapaba "Siguiente →" del marcador (prueba de fuego
  // Los Leones, 04-oct). Sólo un pedido explícito (`request`) se muestra ahí.
  if (!request && esRutaDeScoring(pathname)) return null
  // Lo mismo con el botón fijo de «Nueva ronda» en iPhone.
  if (!request && esRutaDeNuevaRonda(pathname)) return null
  if (!request && isEventRoute(pathname)) return null

  return (
    <div {...{ [BOTTOM_ANCHOR_ATTR]: 'pwa-install' }} style={{
      // Ancla del borde inferior: los avisos (useBottomAnchors) se apoyan sobre él.
      // Sobre la barra inferior, si la hay (sin barra: sobre el safe-area).
      position: 'fixed', bottom: 'calc(17px + max(var(--bottom-nav-height), env(safe-area-inset-bottom, 0px)))', left: '12px', right: '12px', zIndex: 200,
      maxHeight: 'calc(100dvh - 90px - env(safe-area-inset-bottom, 0px))', overflowY: 'auto', boxSizing: 'border-box',
      background: 'var(--bg-surface)', borderRadius: '16px',
      border: '1px solid var(--border)',
      boxShadow: '0 8px 32px rgba(0,0,0,0.15), 0 2px 8px rgba(0,0,0,0.08)',
      padding: '20px',
      animation: 'slideUpBanner 0.4s cubic-bezier(0.32, 0.72, 0, 1)',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_GOLFERS} alt="" width={48} height={48} style={{ display: 'block', borderRadius: '12px', flexShrink: 0 }} />

        {/* Content */}
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)', marginBottom: '4px' }}>
            {request?.title ?? 'Golfers+ funciona mejor como app'}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-2)', lineHeight: 1.4, marginBottom: '14px' }}>
            {request?.reason ?? 'Acceso directo, pantalla completa y notificaciones en vivo.'}
          </div>

          {isIOS ? (
            <div style={{
              fontSize: '12px', color: 'var(--text-2)', lineHeight: 1.5,
              background: 'var(--bg-surface)', borderRadius: '10px', padding: '10px 12px',
              border: '1px solid var(--border)',
            }}>
              <div style={{ fontWeight: 600, color: 'var(--text)', marginBottom: '4px' }}>Para instalar:</div>
              <div>1. Toca <span style={{ fontWeight: 600 }}>Compartir</span> (ícono ↑) en Safari</div>
              <div>2. Selecciona <span style={{ fontWeight: 600 }}>Agregar a pantalla de inicio</span></div>
              {request && <div>3. Ábrela desde el ícono y toca <span style={{ fontWeight: 600 }}>Seguir</span></div>}
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={handleInstall} style={{
                flex: 1, padding: '10px 16px', borderRadius: '10px',
                background: 'var(--brand)', color: 'var(--brand-dark)', border: 'none',
                fontSize: '14px', fontWeight: 700, cursor: 'pointer',
              }}>
                Instalar Golfers+
              </button>
              <button onClick={handleDismiss} style={{
                padding: '10px 16px', borderRadius: '10px',
                background: 'transparent', color: 'var(--text-3)', border: '1px solid var(--border)',
                fontSize: '14px', cursor: 'pointer',
              }}>
                Ahora no
              </button>
            </div>
          )}
        </div>

        {/* Close */}
        <button onClick={handleDismiss} aria-label="Cerrar banner de instalación" style={{
          background: 'none', border: 'none', color: 'var(--text-3)', fontSize: '20px',
          cursor: 'pointer', padding: '0', lineHeight: 1, flexShrink: 0,
        }}>×</button>
      </div>
    </div>
  )
}
