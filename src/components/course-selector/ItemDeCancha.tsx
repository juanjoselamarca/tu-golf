// Una cancha (recorrido) en la lista del selector: estrella de favorita, nombre, club, recorridos y par. Movida tal
// cual desde CourseSelector.tsx al ordenarlo (PR 6 crear torneo v4).

import { canchaOficial } from '@/golf/courses/club-oficial'
import type { MergedCourse } from './catalogo'
import { StarIcon } from './piezas'
import { C } from './tokens'

export function ItemDeCancha({ course, showClub = true, conNombreOficial = false, isSearchResult = false, fav, onElegir, onFavorito }: {
  course: MergedCourse
  showClub?: boolean
  /** El club va en el nombre («C.G. La Dehesa (Norte)») y no en una segunda línea. */
  conNombreOficial?: boolean
  isSearchResult?: boolean
  fav: boolean
  onElegir: () => void
  onFavorito: () => void
}) {
  // Only show verification dot for non-fedegolf search results
  const showVerifiedDot = isSearchResult && course.fuente !== 'fedegolf' && course.verified
  const clubEnElNombre = conNombreOficial && showClub && !!course.clubName
  const clubAparte = showClub && !!course.clubName && !clubEnElNombre
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '14px 16px',
        background: 'var(--bg-surface)',
        border: `1px solid ${C.goldFaint}`,
        borderRadius: 12,
        cursor: 'pointer',
        transition: 'all 0.2s ease',
        minHeight: 56,
      }}
      onClick={() => onElegir()}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'var(--bg-surface)'
        e.currentTarget.style.borderColor = C.gold
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'var(--bg-surface)'
        e.currentTarget.style.borderColor = C.goldFaint
      }}
    >
      {/* Row 1: Name + Star */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {showVerifiedDot && (
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: 'var(--status-live-fg)',
              flexShrink: 0,
            }}
          />
        )}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 15,
            fontWeight: 600,
            color: C.ivory,
            // H05: permitir 2 lineas para evitar truncados agresivos tipo
            // "C.G. Las Brisas De Santo D…". Clamp a 2 lineas con ellipsis.
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical' as const,
            overflow: 'hidden',
            lineHeight: 1.3,
            wordBreak: 'break-word',
          }}
        >
          {clubEnElNombre ? canchaOficial(`${course.clubName} - ${course.displayName}`) : course.displayName}
        </div>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onFavorito() }}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 4,
            display: 'flex',
            alignItems: 'center',
            flexShrink: 0,
          }}
          aria-label={fav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
        >
          <StarIcon filled={fav} size={16} />
        </button>
        {/* H04: chevron-right consistente en todo item clickeable. Señala
            que el card completo es tappable (ir al siguiente paso del wizard). */}
        <span
          aria-hidden="true"
          style={{ display: 'flex', alignItems: 'center', color: C.tertiary, flexShrink: 0 }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </span>
      </div>
      {/* Row 2: Club + Par + loops badge + V/D toggle */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {clubAparte && (
          <span
            style={{
              fontSize: 12,
              color: C.tertiary,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              flex: 1,
              minWidth: 0,
            }}
          >
            {course.clubName}
          </span>
        )}
        {clubAparte ? null : <span style={{ flex: 1 }} />}
        {course.loops.length >= 2 && (
          <span
            style={{
              fontSize: 11,
              color: C.gold,
              background: C.goldFaint,
              padding: '1px 6px',
              borderRadius: 4,
              flexShrink: 0,
              fontWeight: 600,
            }}
          >
            {course.loops.map(l => l.name).join(' / ')}
          </span>
        )}
        {course.parTotal && (
          <span style={{ fontSize: 12, color: C.muted, flexShrink: 0 }}>
            Par {course.parTotal}
          </span>
        )}
      </div>
    </div>
  )
}
