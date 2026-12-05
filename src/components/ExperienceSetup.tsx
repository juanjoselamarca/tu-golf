'use client'

import { useState, useEffect } from 'react'
import { isPushSupported, getPermissionState, requestPermission, getNotifPrefs, setNotifPrefs } from '@/lib/push-notifications'
import { Flag, Eye } from '@/components/icons'
import { Toggle } from '@/components/ui/Toggle'

/**
 * Panel de configuración de experiencia.
 * Se puede usar inline en /perfil o como modal.
 */
export function ExperiencePanel({ onClose }: { onClose?: () => void }) {
  const [prefs, setPrefs] = useState(getNotifPrefs())
  const [permState, setPermState] = useState<NotificationPermission | 'unsupported'>('default')
  const [supported, setSupported] = useState(true)

  useEffect(() => {
    setSupported(isPushSupported())
    setPermState(getPermissionState())
  }, [])

  const togglePref = async (key: 'spectator' | 'player') => {
    const newVal = !prefs[key]

    // If enabling and permission not granted, request it
    if (newVal && permState !== 'granted') {
      const granted = await requestPermission()
      setPermState(granted ? 'granted' : 'denied')
      if (!granted) return // Can't enable without permission
    }

    const updated = { ...prefs, [key]: newVal }
    setPrefs(updated)
    setNotifPrefs(updated)
    localStorage.setItem('golfers-experience-seen', '1')
  }

  return (
    <div style={{ padding: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
        <div>
          <div style={{ fontFamily: '"Playfair Display", serif', fontSize: '22px', fontWeight: 700, color: 'var(--text)' }}>
            Tu experiencia
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-2)', marginTop: '2px' }}>
            Configura cómo Golfers+ te acompaña en la cancha
          </div>
        </div>
        {onClose && (
          <button onClick={onClose} style={{
            background: 'none', border: 'none', color: 'var(--text-3)',
            fontSize: '24px', cursor: 'pointer', padding: '4px',
          }}>×</button>
        )}
      </div>

      {!supported && (
        <div style={{
          background: 'var(--status-open-bg)', border: '1px solid var(--border)', borderRadius: '12px',
          padding: '14px 16px', marginBottom: '16px', fontSize: '13px', color: 'var(--text)', lineHeight: 1.5,
        }}>
          Tu navegador no soporta notificaciones. Para la mejor experiencia, agrega Golfers+ a tu pantalla de inicio.
        </div>
      )}

      {permState === 'denied' && (
        <div style={{
          background: 'var(--status-open-bg)', border: '1px solid var(--border)', borderRadius: '12px',
          padding: '14px 16px', marginBottom: '16px', fontSize: '13px', color: 'var(--text)', lineHeight: 1.5,
        }}>
          Las notificaciones están bloqueadas en tu navegador. Ve a Configuración → Golfers+ → Permitir notificaciones.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Spectator toggle */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '12px',
          padding: '14px 0',
          borderBottom: '1px solid var(--border)',
        }}>
          <Eye size={18} strokeWidth={1.5} style={{ color: prefs.spectator ? 'var(--brand-on-bg)' : 'var(--text-3)', flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)' }}>Alertas de espectador</div>
            <div style={{ fontSize: '11px', color: 'var(--text-3)', marginTop: '2px', lineHeight: 1.4 }}>
              Birdies, eagles y cambios de posición en vivo
            </div>
          </div>
          <Toggle
            checked={prefs.spectator}
            onChange={() => togglePref('spectator')}
            disabled={!supported || permState === 'denied'}
            ariaLabel="Alertas de espectador"
          />
        </div>

        {/* Player toggle */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '12px',
          padding: '14px 0',
        }}>
          <Flag size={18} strokeWidth={1.5} style={{ color: prefs.player ? 'var(--brand-on-bg)' : 'var(--text-3)', flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)' }}>Scorecard inteligente</div>
            <div style={{ fontSize: '11px', color: 'var(--text-3)', marginTop: '2px', lineHeight: 1.4 }}>
              Recordatorio si olvidas anotar un hoyo
            </div>
          </div>
          <Toggle
            checked={prefs.player}
            onChange={() => togglePref('player')}
            disabled={!supported || permState === 'denied'}
            ariaLabel="Scorecard inteligente"
          />
        </div>
      </div>

      <div style={{ marginTop: '20px', fontSize: '12px', color: 'var(--text-3)', textAlign: 'center' }}>
        Las alertas de espectador se desactivan automáticamente al terminar la ronda
      </div>
    </div>
  )
}
