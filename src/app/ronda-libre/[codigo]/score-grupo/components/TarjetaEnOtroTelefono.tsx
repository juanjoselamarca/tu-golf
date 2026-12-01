'use client'

import Link from 'next/link'
import { SCORER_THEME as theme } from '@/components/ronda/scorer-theme'

/**
 * La tarjeta de torneo pasó a otro teléfono (el organizador cambió el anotador): pantalla completa, sin franja.
 * Mientras este teléfono entrega lo que le quedó sin subir, lo dice; después, quién la anota ahora y, si entregó
 * golpes que el servidor guardó como tardíos, que los revisa el organizador. Un solo camino: la ronda en vivo.
 */
export function TarjetaEnOtroTelefono({ codigo, nombre, entregando, entrego }: {
  codigo: string
  /** Quién anota ahora (nunca vacío: `useAnotadorVigente` trae el genérico). */
  nombre: string
  /** Todavía sale la cola de este teléfono. */
  entregando: boolean
  /** Entregó golpes como tardíos. */
  entrego: boolean
}) {
  return (
    <main
      role="status"
      aria-live="polite"
      style={{
        minHeight: '100dvh', background: theme.bg, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center', gap: '20px',
      }}
    >
      {entregando ? (
        <p style={{ fontSize: '20px', fontWeight: 600, color: theme.text, margin: 0, lineHeight: 1.3 }}>
          Enviando lo que anotaste…
        </p>
      ) : (
        <>
          <h1 style={{ fontSize: '22px', fontWeight: 700, color: theme.text, margin: 0, lineHeight: 1.3, maxWidth: '22ch' }}>
            Esta tarjeta ahora la anota {nombre}
          </h1>
          {entrego && (
            <p style={{ fontSize: '16px', color: theme.textMuted, margin: 0, lineHeight: 1.4, maxWidth: '30ch' }}>
              Lo que anotaste sin señal lo revisa el organizador
            </p>
          )}
        </>
      )}
      <Link
        href={`/ronda-libre/${codigo}`}
        style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '48px', minWidth: '220px',
          padding: '12px 24px', borderRadius: '12px', background: 'var(--brand)', color: 'var(--brand-dark)',
          fontSize: '16px', fontWeight: 600, textDecoration: 'none',
        }}
      >
        Ver la ronda en vivo
      </Link>
    </main>
  )
}
