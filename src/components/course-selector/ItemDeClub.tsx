// Un club en la lista del selector (primer nivel: club → recorrido). Con un solo recorrido lo elige al tocarlo; con
// varios, se abre y muestra sus recorridos (`children`). Movido tal cual desde CourseSelector.tsx al ordenarlo (PR 6
// crear torneo v4).

import type { ClubGroup } from './catalogo'
import { C } from './tokens'

export function ItemDeClub({ group, expanded, onAbrir, children }: {
  group: ClubGroup
  expanded: boolean
  onAbrir: () => void
  children: React.ReactNode
}) {
  const count = group.courses.length
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '14px 16px',
          background: expanded ? C.selectedBg : 'var(--bg-surface)',
          border: `1px solid ${expanded ? C.gold : C.goldFaint}`,
          borderRadius: 12,
          cursor: 'pointer',
          transition: 'all 0.2s ease',
          minHeight: 60,
        }}
        onClick={onAbrir}
        onMouseEnter={(e) => {
          if (!expanded) {
            e.currentTarget.style.background = 'var(--bg-surface)'
            e.currentTarget.style.borderColor = C.gold
          }
        }}
        onMouseLeave={(e) => {
          if (!expanded) {
            e.currentTarget.style.background = 'var(--bg-surface)'
            e.currentTarget.style.borderColor = C.goldFaint
          }
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 16,
              fontWeight: 600,
              color: C.ivory,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {group.clubName}
          </div>
          {count > 1 && (
            <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
              {count} recorridos
            </div>
          )}
        </div>
        {/* H04: chevron consistente en todo item clickeable.
            Solo un recorrido: chevron-right apunta al siguiente paso.
            Multi-recorrido: chevron rota 90deg cuando esta expandido. */}
        <span
          aria-hidden="true"
          style={{
            display: 'flex', alignItems: 'center',
            color: expanded ? C.gold : C.tertiary,
            transform: expanded && count > 1 ? 'rotate(90deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease, color 0.2s ease',
            flexShrink: 0,
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </span>
      </div>
      {expanded && count > 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 12 }}>
          {children}
        </div>
      )}
    </div>
  )
}
