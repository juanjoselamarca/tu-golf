'use client'

import { useEffect, useState } from 'react'
import type { GrupoSaveStatus } from '../hooks/useGrupoScoreSave'

export type VistaDelGuardado = 'enviando' | 'guardado' | 'sin_enviar'

/**
 * Qué dice el ícono de guardado del scorer de grupo / de la salida. Sin enviar gana a todo (los golpes quedan en el
 * teléfono); después, enviando; «guardado» solo con un envío aceptado y nada nuevo por enviar. Con golpes recién
 * anotados que aún no salen (`porEnviar`), ni «guardado» ni «enviando»: no se dice lo que no se sabe.
 */
export function vistaDelGuardado(
  estado: GrupoSaveStatus, { sinEnviar, porEnviar, huboGuardado }: { sinEnviar: boolean; porEnviar: boolean; huboGuardado: boolean },
): VistaDelGuardado | null {
  if (sinEnviar || estado === 'error') return 'sin_enviar'
  if (estado === 'saving') return 'enviando'
  if (porEnviar) return null
  if (estado === 'saved' || huboGuardado) return 'guardado'
  return null
}

const TEXTO: Record<VistaDelGuardado, { titulo: string; detalle: string; color: string }> = {
  guardado: { titulo: 'Guardado', detalle: 'Tus golpes ya están en el servidor.', color: 'var(--status-live-fg)' },
  enviando: { titulo: 'Enviando…', detalle: 'Tus golpes se están enviando.', color: 'var(--text-2)' },
  sin_enviar: {
    titulo: 'Sin enviar',
    detalle: 'Tus golpes quedan en este teléfono y se envían solos cuando vuelva la señal.',
    color: 'var(--score-bogey-fg)',
  },
}

/** Tiempo que queda abierta la explicación tras tocar el ícono. */
const DETALLE_ABIERTO_MS = 4000

/**
 * Ícono de guardado en el encabezado del scorer de grupo / de la salida (revisión UX LB Open A1). Antes la única señal
 * era una línea de 3 px arriba, dorada o verde: invisible al sol y solo por color. Ahora cada estado tiene su FORMA
 * (✓ en círculo, flecha hacia arriba, nube tachada) y su nombre para el lector; al tocarlo dice en palabras qué pasa
 * (aviso = ícono que se abre, nunca franja: memoria `feedback_avisos_como_icono`). El hueco de 44 px está siempre, con
 * o sin ícono: el encabezado no se corre al aparecer.
 */
export function EstadoDelGuardado({ estado, sinEnviar, porEnviar }: { estado: GrupoSaveStatus; sinEnviar: boolean; porEnviar: boolean }) {
  // Un envío aceptado ya pasó: tras «saved» el hook vuelve a «idle» en 1,5 s y el ícono sigue diciendo «Guardado».
  const [huboGuardado, setHuboGuardado] = useState(false)
  if (estado === 'saved' && !huboGuardado) setHuboGuardado(true)
  const vista = vistaDelGuardado(estado, { sinEnviar, porEnviar, huboGuardado })
  const [abierto, setAbierto] = useState(false)

  useEffect(() => {
    if (!abierto) return
    const id = setTimeout(() => setAbierto(false), DETALLE_ABIERTO_MS)
    return () => clearTimeout(id)
  }, [abierto])

  const t = vista ? TEXTO[vista] : null
  return (
    <div style={{ position: 'relative', width: '44px', height: '44px', flexShrink: 0 }}>
      {/* Lo que el lector anuncia al cambiar (sin repetir el detalle). */}
      <span aria-live="polite" className="sr-only">{t?.titulo ?? ''}</span>
      {t && vista && (
        <button
          type="button"
          data-testid="estado-del-guardado"
          data-vista={vista}
          aria-label={`${t.titulo}. ${t.detalle}`}
          aria-expanded={abierto}
          onClick={() => setAbierto(a => !a)}
          style={{
            width: '44px', height: '44px', padding: 0, border: 'none', background: 'none', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.color, touchAction: 'manipulation',
          }}
        >
          <IconoDelGuardado vista={vista} />
        </button>
      )}
      {t && abierto && (
        <p
          role="note"
          style={{
            position: 'absolute', top: '44px', right: '-52px', zIndex: 30, width: '220px', margin: 0, padding: '10px 12px',
            borderRadius: '12px', background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)',
            fontSize: '14px', lineHeight: 1.35, color: 'var(--text)', textAlign: 'left',
          }}
        >
          <strong style={{ color: t.color, fontWeight: 700 }}>{t.titulo}.</strong> {t.detalle}
        </p>
      )}
    </div>
  )
}

function IconoDelGuardado({ vista }: { vista: VistaDelGuardado }) {
  const comun = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (vista === 'guardado') {
    return <svg {...comun}><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.5 2.5L16 9.5" /></svg>
  }
  if (vista === 'enviando') {
    return <svg {...comun}><path d="M12 19V6" /><path d="m6 11 6-6 6 6" /></svg>
  }
  return (
    <svg {...comun}>
      <path d="M7 18h10a4 4 0 0 0 .9-7.9A6 6 0 0 0 6.4 9.2 4.5 4.5 0 0 0 7 18Z" />
      <path d="m3 3 18 18" />
    </svg>
  )
}
