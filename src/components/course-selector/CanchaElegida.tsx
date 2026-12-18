// La cancha ya elegida en el selector: nombre, club, par, «Varones / Damas» (si corresponde) y «Cambiar». Movida
// tal cual desde CourseSelector.tsx al ordenarlo (PR 6 crear torneo v4).

import { stripGenderMarker } from '@/golf/courses/course-name'
import type { Gender, MergedCourse } from './catalogo'
import { GenderToggle } from './piezas'
import { C } from './tokens'

export function CanchaElegida({ nombre, curso, gender, conGenero, onGenero, onCambiar }: {
  nombre: string
  /** null: cancha escrita a mano (o que llegó solo con su nombre). */
  curso: MergedCourse | null
  gender: Gender
  conGenero: boolean
  onGenero: (g: Gender) => void
  onCambiar: () => void
}) {
  if (curso) {
    const par = gender === 'F'
      ? (curso.damasParTotal ?? curso.varonesParTotal)
      : (curso.varonesParTotal ?? curso.damasParTotal)

    return (
      <div
        style={{
          background: C.cardGradient,
          border: `1px solid ${C.goldDim}`,
          borderRadius: 14,
          padding: '14px 16px',
          transition: 'all 0.2s ease',
        }}
      >
        {/* Inbox 7a18d95b: flexWrap evita que toggle Varones/Damas + botón
            Cambiar le coman ancho al nombre en mobile angosto y rompan el
            texto carácter-por-carácter por culpa de wordBreak: break-word. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div
              style={{
                fontSize: 16,
                fontWeight: 600,
                color: C.ivory,
                // H05: 2 lineas con ellipsis en vez de truncado agresivo single-line.
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical' as const,
                overflow: 'hidden',
                lineHeight: 1.3,
                wordBreak: 'break-word',
              }}
            >
              {curso.displayName}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              {curso.clubName && (
                <span style={{ fontSize: 13, color: C.gold }}>
                  {curso.clubName}
                </span>
              )}
              {par && (
                <span style={{ fontSize: 12, color: C.muted }}>
                  Par {par}
                </span>
              )}
            </div>
          </div>
          {conGenero && curso.varonesId && curso.damasId && (
            <GenderToggle
              value={gender}
              onChange={(g) => {
                onGenero(g)
              }}
            />
          )}
          <button
            type="button"
            onClick={onCambiar}
            style={{
              padding: '6px 14px',
              fontSize: 13,
              fontWeight: 500,
              color: C.muted,
              background: C.white04,
              border: `1px solid ${C.goldFaint}`,
              borderRadius: 8,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              minHeight: 44,
            }}
          >
            Cambiar
          </button>
        </div>
      </div>
    )
  }

  // Simple selected (custom or from initialValue without course object)
    return (
      <div
        style={{
          background: C.cardGradient,
          border: `1px solid ${C.goldDim}`,
          borderRadius: 14,
          padding: '14px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <span
          style={{
            flex: 1,
            fontSize: 14,
            color: C.ivory,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {stripGenderMarker(nombre)}
        </span>
        <button
          type="button"
          onClick={onCambiar}
          style={{
            padding: '6px 14px',
            fontSize: 13,
            fontWeight: 500,
            color: C.muted,
            background: C.white04,
            border: `1px solid ${C.goldFaint}`,
            borderRadius: 8,
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            minHeight: 44,
          }}
        >
          Cambiar
        </button>
      </div>
    )
}
