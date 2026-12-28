'use client'

// src/app/organizador/nuevo/sections/DescripcionYPortadaSection.tsx
//
// «Descripción y portada», dentro de «Más opciones» del paso 3 (diseño v4). Nombre, fecha y primera salida se
// escriben en el paso 1 (`pasos/PasoBasico`).

import type { TournamentConfig } from '@/lib/draft/types'
import { CoverUploader } from '@/components/tournament-draft/CoverUploader'
import { canchaDeLaOpcion } from '@/components/tournament-draft/VistaPreviaDeLaPortada'
import type { CourseOption } from '../types'
import { cardStyle, titleStyle, fieldStyle, labelStyle, inputStyle } from '../styles'
import { InlineFieldError, useFieldErrors } from '../components/InlineFieldError'
import { DESCRIPCION_MAX } from '@/lib/draft/schema'
import { FONT_SIZE } from '@/lib/font-size'

export interface DescripcionYPortadaSectionProps {
  config: TournamentConfig
  applyChange: (partial: Partial<TournamentConfig>) => void
  draftId: string
  /** Catálogo de canchas: la vista previa de la portada pinta la cancha como la ficha. */
  courses: readonly CourseOption[]
}

export function DescripcionYPortadaSection({ config, applyChange, draftId, courses }: DescripcionYPortadaSectionProps) {
  const fieldError = useFieldErrors()
  const descError = fieldError('description')

  return (
    <section style={cardStyle}>
      <h2 style={titleStyle}>Descripción y portada</h2>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="t-desc">Descripción del torneo</label>
        <textarea
          id="t-desc"
          value={config.description ?? ''}
          placeholder="Código de vestimenta, cuota de inscripción, formato de salida, premios..."
          maxLength={DESCRIPCION_MAX}
          rows={3}
          style={{ ...inputStyle, resize: 'vertical' as const, ...descError.borderStyle }}
          {...descError.inputProps}
          onChange={(e) => applyChange({ description: e.target.value })}
        />
        <InlineFieldError state={descError} />
        <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-secondary)', textAlign: 'right' as const }}>
          {(config.description ?? '').length}/{DESCRIPCION_MAX}
        </span>
      </div>

      <div style={fieldStyle}>
        <span style={labelStyle}>Foto de portada</span>
        <CoverUploader
          draftId={draftId}
          value={config.cover_image_url}
          onChange={(url) => applyChange({ cover_image_url: url })}
          nombreDelTorneo={config.name}
          canchaDelTorneo={canchaDeLaOpcion(courses, config.rounds?.[0]?.course_id)}
        />
      </div>
    </section>
  )
}
