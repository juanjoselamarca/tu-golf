'use client'

// src/app/organizador/nuevo/components/AvisosDeLaCancha.tsx
//
// Guardarrail de rating bajo la cancha de una ronda (lista de rondas y paso «Cancha»): el veredicto depende de los
// hoyos elegidos. Bloqueante (no se puede crear) o leve (se puede, con advertencia). Una cancha creada durante la
// sesión no está en `courses` (viene del SSR): ahí no hay aviso y manda el gate del servidor.

import type { CourseOption } from '../types'
import { FONT_SIZE } from '@/lib/font-size'

export function AvisosDeLaCancha({ cancha, hoyos }: { cancha: CourseOption | null | undefined; hoyos: number }) {
  const veredicto = cancha?.aptitud?.[hoyos as 9 | 18]
  const bloqueante = veredicto && !veredicto.apta ? veredicto.mensaje : null
  const leve = veredicto?.apta ? veredicto.advertencia : null
  return (
    <>
      {bloqueante && (
        <div style={avisoCanchaStyle} role="alert">
          <span style={avisoIconStyle} aria-hidden="true">!</span>
          {/* El mensaje del dominio es el único texto: ya dice qué pasa y qué hacer. */}
          <span>
            <strong>{cancha?.nombre}</strong> — {bloqueante}
          </span>
        </div>
      )}
      {leve && (
        <div style={avisoCanchaStyle}>
          <span style={avisoIconStyle} aria-hidden="true">!</span>
          <span>{leve}</span>
        </div>
      )}
    </>
  )
}

const avisoCanchaStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 8,
  padding: '10px 12px',
  borderRadius: 8,
  background: 'rgba(217, 119, 6, 0.10)',
  border: '1px solid rgba(217, 119, 6, 0.35)',
  color: 'var(--text-primary)',
  fontSize: FONT_SIZE.caption,
  lineHeight: 1.4,
}

const avisoIconStyle: React.CSSProperties = {
  flexShrink: 0,
  width: 16,
  height: 16,
  borderRadius: 999,
  background: '#d97706',
  color: '#fff',
  fontWeight: 700,
  fontSize: FONT_SIZE.caption,
  lineHeight: '16px',
  textAlign: 'center',
}
