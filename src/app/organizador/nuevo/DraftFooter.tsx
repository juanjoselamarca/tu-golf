'use client'

// src/app/organizador/nuevo/DraftFooter.tsx
//
// Pie fijo del editor. Arriba, una línea «Falta: …» (lo-que-falta.ts) que lleva al primer campo al
// tocarla; abajo «Vista previa» (siempre habilitada) y «Crear torneo →», el único botón de oro,
// deshabilitado mientras haya un bloqueo. La línea y el botón leen la misma lista de bloqueos.

import { useMemo, useState } from 'react'
import type { TournamentConfig } from '@/lib/draft/types'
import { validateGolfRules, type ValidationError } from '@/golf/tournament-config-validator'
import type { CourseOption } from './types'
import { idDelCampo, loQueFalta } from './lo-que-falta'
import { focusFirstInvalidField } from './components/DraftSyncStatus'

export interface DraftFooterProps {
  draftId: string
  config: TournamentConfig
  /**
   * Catálogo con la aptitud precalculada. Requerido: si fuera opcional, dejar
   * de pasarlo apagaría el blocker sin que TypeScript diga nada.
   */
  courses: CourseOption[]
  onPreview: () => void
  onCreate: () => Promise<void>
}

export function DraftFooter({ config, courses, onPreview, onCreate }: DraftFooterProps) {
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const validation = useMemo(() => validateGolfRules(config), [config])

  // Guardarrail de rating: espeja el gate duro del servidor
  // (`api/torneos/draft/[id]/create-tournament`) para que el organizador vea el
  // motivo ANTES de apretar "Crear torneo", no como error después.
  const canchasNoAptas = useMemo<ValidationError[]>(() => {
    if (!courses.length) return []
    const porId = new Map(courses.map((c) => [c.id, c]))
    const out: ValidationError[] = []
    for (const r of config.rounds) {
      if (!r.course_id) continue
      const veredicto = porId.get(r.course_id)?.aptitud?.[r.hole_count]
      if (veredicto && !veredicto.apta && veredicto.mensaje) {
        out.push({
          code: 'round_course_not_apt',
          field: `rounds[${r.round_number}].course_id`,
          message: `Ronda ${r.round_number}: ${veredicto.mensaje}`,
        })
      }
    }
    return out
  }, [config.rounds, courses])

  const ready =
    validation.isReadyToCreate && validation.errors.length === 0 && canchasNoAptas.length === 0

  // Lista de motivos por los cuales el botón está bloqueado, en el orden del formulario
  // (nombre y fecha, cancha, cómo juegan): la línea «Falta» los nombra en ese orden.
  const blockers = useMemo<ValidationError[]>(() => {
    const out: ValidationError[] = []
    if (!config.name?.trim()) {
      out.push({
        code: 'name_required',
        field: 'name',
        message: 'Falta el nombre del torneo',
      })
    }
    if (!config.date_start) {
      out.push({
        code: 'date_required',
        field: 'date_start',
        message: 'Falta la fecha de inicio',
      })
    }
    config.rounds.forEach((r, idx) => {
      if (!r.date) {
        out.push({
          code: 'round_date_required',
          field: `rounds[${idx}].date`,
          message: `Falta fecha en la ronda ${r.round_number}`,
        })
      }
      if (!r.course_id) {
        out.push({
          code: 'round_course_required',
          field: `rounds[${idx}].course_id`,
          message: `Falta cancha en la ronda ${r.round_number}`,
        })
      }
    })
    out.push(...validation.errors, ...canchasNoAptas)
    return out
  }, [config, validation.errors, canchasNoAptas])

  const falta = useMemo(() => loQueFalta(blockers), [blockers])

  const handleCreate = async () => {
    if (!ready || submitting) return
    setSubmitting(true)
    setErrorMsg(null)
    try {
      await onCreate()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error creando el torneo')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={containerStyle}>
      {errorMsg && (
        <div style={errorStyle} role="alert">
          {errorMsg}
        </div>
      )}

      {!ready && blockers.length > 0 && (
        <button type="button" style={faltaStyle} onClick={() => irAlCampo(falta.primerCampo)} aria-live="polite">
          <b style={faltaTituloStyle}>Falta:</b>{' '}
          {[falta.datos, ...falta.reglas].filter(Boolean).join('. ')}
        </button>
      )}

      <div style={rowStyle}>
        <button type="button" style={previewButtonStyle} onClick={onPreview}>
          Vista previa
        </button>

        <button
          type="button"
          style={createButtonStyle(ready, submitting)}
          disabled={!ready || submitting}
          onClick={handleCreate}
        >
          {submitting ? 'Creando...' : 'Crear torneo →'}
        </button>
      </div>
    </div>
  )
}

/** Lleva al campo donde se corrige el primer bloqueo; sin un campo conocido, al primero marcado con error. */
function irAlCampo(campo: string | null): void {
  const id = idDelCampo(campo)
  const caja = id ? document.getElementById(id) : null
  const destino = caja?.matches('input, select, textarea, button')
    ? caja
    : caja?.querySelector<HTMLElement>('input, select, textarea, button')
  if (!destino) {
    focusFirstInvalidField()
    return
  }
  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  destino.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'center' })
  destino.focus({ preventScroll: true })
}

const containerStyle: React.CSSProperties = {
  position: 'sticky',
  bottom: 'var(--bottom-nav-height)',
  left: 0,
  right: 0,
  zIndex: 20,
  // Sin barra inferior (el Navbar la esconde en /organizador/*) el pie toca el borde: el safe-area lo saca de la zona
  // del gesto del iPhone. Con barra, su alto ya lo incluye y el max deja los 12 px de siempre.
  padding: '8px 16px max(12px, calc(12px + env(safe-area-inset-bottom, 0px) - var(--bottom-nav-height)))',
  margin: '0 -16px',
  borderTop: '1px solid var(--border-md)',
  background: 'var(--bg-surface)',
  fontFamily: '"DM Sans", sans-serif',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
}

const rowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
}

// Fantasma: es navegación, no compite con el botón de oro.
const previewButtonStyle: React.CSSProperties = {
  appearance: 'none',
  fontFamily: 'inherit',
  fontWeight: 600,
  fontSize: 14,
  minHeight: 44,
  padding: '0 4px',
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  cursor: 'pointer',
}

// Deshabilitado sin gris claro fijo (se veía blanco en oscuro): transparente, con el borde de los
// campos y el texto en --text-2 (4,5:1 en ambos temas).
const createButtonStyle = (ready: boolean, submitting: boolean): React.CSSProperties => ({
  appearance: 'none',
  fontFamily: 'inherit',
  fontWeight: 700,
  fontSize: 14,
  minHeight: 44,
  padding: '0 20px',
  borderRadius: 8,
  border: ready ? '1px solid var(--brand-gold)' : '1px solid var(--campo, var(--border-md))',
  background: ready ? 'var(--brand-gold)' : 'transparent',
  color: ready ? '#0a1419' : 'var(--text-2)',
  cursor: ready && !submitting ? 'pointer' : 'not-allowed',
  transition: 'background-color 150ms ease',
  opacity: submitting ? 0.7 : 1,
})

// La línea «Falta: …»: una o dos líneas de 13 px en el mismo pie, sin caja. Es un botón: tocarla
// lleva al primer campo que falta (el pie fijo tapa el formulario, no hay que buscarlo a mano).
const faltaStyle: React.CSSProperties = {
  appearance: 'none',
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  width: '100%',
  minHeight: 32,
  padding: '6px 0 0',
  border: 'none',
  background: 'transparent',
  textAlign: 'left',
  fontFamily: 'inherit',
  fontSize: 13,
  lineHeight: 1.35,
  color: 'var(--text-2)',
  cursor: 'pointer',
}

const faltaTituloStyle: React.CSSProperties = {
  fontWeight: 600,
  color: 'var(--text)',
}

const errorStyle: React.CSSProperties = {
  background: 'var(--error-bg)',
  color: 'var(--error-fg)',
  padding: '8px 12px',
  borderRadius: 8,
  fontSize: 13,
  border: '1px solid var(--error-border)',
}
