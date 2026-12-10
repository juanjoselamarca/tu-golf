'use client'

/**
 * src/components/en-vivo/TiraDeLaJugada.tsx
 *
 * La tira de la jugada (leaderboards en vivo, diseño cerrado 10-dic): una franja oscura abajo de la pantalla con un
 * filete del color del equipo y una línea («Punto Senior · Ross gana 3&2 a Lamarca»). Entra desde abajo, se queda y
 * sale en 4,5 s; con movimiento reducido aparece y desaparece sin deslizarse. Se muestra una vez por `version` (la
 * de `useActualizacionEnVivo`); varias jugadas de la misma actualización van juntas, una sobre otra.
 *
 * Quién la pide y cuándo es del leaderboard (Ryder: solo puntos; Padre-Hijo: solo cambio de líder). No tapa nada
 * tocable: `pointer-events: none`, y se anuncia al lector de pantalla (`role="status"`).
 */

import { useEffect, useState } from 'react'
import { DURACION_TIRA_MS } from '@/lib/en-vivo/transiciones'

export interface JugadaDeLaTira {
  id: string
  texto: string
  /** Color del filete (token: `var(--copa-b)`, `var(--trofeo)`…). */
  color: string
}

export function TiraDeLaJugada({ jugadas, version }: { jugadas: readonly JugadaDeLaTira[]; version: number }) {
  /** Última versión cuya tira ya cumplió su tiempo. */
  const [terminada, setTerminada] = useState<number | null>(null)
  const hay = jugadas.length > 0
  useEffect(() => {
    if (!hay) return
    // Un poco antes del final: la animación va con `backwards` y no debe volver a su primer cuadro.
    const t = setTimeout(() => setTerminada(version), DURACION_TIRA_MS - 60)
    return () => clearTimeout(t)
  }, [version, hay])
  if (!hay || terminada === version) return null
  return (
    <div
      role="status"
      data-testid="tira-de-la-jugada"
      style={{
        position: 'fixed', left: '12px', right: '12px', bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
        zIndex: 60, pointerEvents: 'none', display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'center',
      }}
    >
      {jugadas.map((j) => (
        <div
          key={`${version}-${j.id}`}
          className="ev-tira"
          style={{
            width: '100%', maxWidth: '480px', minHeight: '52px', boxSizing: 'border-box', display: 'flex', alignItems: 'center',
            gap: '10px', padding: '8px 14px', borderRadius: '12px', background: 'var(--tira-fondo)', color: 'var(--tira-texto)',
            boxShadow: '0 6px 20px rgba(0,0,0,.18)', fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
          }}
        >
          <span aria-hidden style={{ flex: 'none', width: '4px', alignSelf: 'stretch', borderRadius: '2px', background: j.color }} />
          <span style={{ fontSize: '14px', lineHeight: 1.35 }}>{j.texto}</span>
        </div>
      ))}
    </div>
  )
}
