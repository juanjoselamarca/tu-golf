'use client'

import Link from 'next/link'
import { SCORER_THEME as theme } from '@/components/ronda/scorer-theme'
import { loginUrl } from '@/lib/auth/login-url'
import type { EntregaDeLaTarjeta } from '../hooks/useAnotadorVigente'

const titulo = { fontSize: '22px', fontWeight: 700, color: theme.text, margin: 0, lineHeight: 1.3, maxWidth: '24ch' } as const
const detalle = { fontSize: '16px', color: theme.textMuted, margin: 0, lineHeight: 1.4, maxWidth: '32ch' } as const
const boton = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '48px', minWidth: '220px',
  padding: '12px 24px', borderRadius: '12px', background: 'var(--brand-on-bg)', color: 'var(--on-brand-on-bg)',
  fontSize: '16px', fontWeight: 600, textDecoration: 'none',
} as const

/** Indicador de que el teléfono sigue trabajando (sin movimiento con «reducir movimiento»). */
function Actividad() {
  return (
    <span
      aria-hidden="true"
      className="inline-block w-8 h-8 rounded-full animate-spin motion-reduce:animate-none"
      style={{ border: `3px solid ${theme.textMuted}`, borderTopColor: 'transparent' }}
    />
  )
}

/**
 * La tarjeta de torneo pasó a otro teléfono (el organizador cambió el anotador): pantalla completa, sin franja.
 * Mientras este teléfono entrega lo que le quedó sin subir, lo dice y no ofrece salir (la ronda en vivo no vacía la
 * cola): enviando, sin señal o sin sesión. Con la ronda cerrada antes de que llegara, un estado final: lo pendiente no
 * entró y hay que avisar al organizador. Entregado: quién la anota ahora y la ronda en vivo.
 */
export function TarjetaEnOtroTelefono({ codigo, nombre, entrega, entrego, apartados }: {
  codigo: string
  /** Quién anota ahora (nunca vacío: `useAnotadorVigente` trae el genérico). */
  nombre: string
  /** En qué va la entrega de lo que quedó en este teléfono (`entregaDeLaTarjeta`). */
  entrega: EntregaDeLaTarjeta
  /** Entregó golpes como tardíos. */
  entrego: boolean
  /** Golpes que el servidor no tomó y quedaron guardados en este teléfono. */
  apartados: boolean
}) {
  const vivo = (
    <Link href={`/ronda-libre/${codigo}`} style={boton}>
      Ver la ronda en vivo
    </Link>
  )
  return (
    <main
      style={{
        minHeight: '100dvh', background: theme.bg, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center',
      }}
    >
      <div role="status" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
        {entrega === 'enviando' && (
          <>
            <Actividad />
            <p style={titulo}>Enviando lo que anotaste…</p>
            <p style={detalle}>No cierres esta pantalla</p>
          </>
        )}
        {entrega === 'sin_senal' && (
          <>
            <Actividad />
            <p style={titulo}>Sin señal</p>
            <p style={detalle}>No cierres esta pantalla: se envía apenas vuelva</p>
          </>
        )}
        {entrega === 'sin_sesion' && (
          <>
            <p style={titulo}>Inicia sesión para enviar lo que anotaste</p>
            <p style={detalle}>Quedó guardado en este teléfono</p>
            <Link href={loginUrl(`/ronda-libre/${codigo}/score-grupo`)} style={boton}>
              Iniciar sesión
            </Link>
          </>
        )}
        {entrega === 'ronda_cerrada' && (
          <>
            <h1 style={titulo}>La ronda se cerró antes de enviar lo que anotaste</h1>
            <p style={detalle}>Lo pendiente no entró y quedó en este teléfono. Avisa al organizador</p>
            {vivo}
          </>
        )}
        {entrega === 'entregada' && (
          <>
            <h1 style={titulo}>Esta tarjeta ahora la anota {nombre}</h1>
            {entrego && <p style={detalle}>Lo que anotaste sin señal lo revisa el organizador</p>}
            {apartados && <p style={detalle}>Parte de lo que anotaste no entró y quedó en este teléfono. Avisa al organizador</p>}
            {vivo}
          </>
        )}
      </div>
    </main>
  )
}
