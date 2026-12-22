// Piezas chicas del selector de canchas (movidas tal cual desde CourseSelector.tsx).

import { C } from './tokens'
import type { Gender } from './catalogo'

export function StarIcon({ filled, size = 18 }: { filled: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? C.gold : 'none'}
      stroke={filled ? C.gold : C.tertiary}
      strokeWidth={1.5}
      style={{ flexShrink: 0, transition: 'all 0.2s ease' }}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z"
      />
    </svg>
  )
}

export function GenderToggle({ value, onChange }: { value: Gender; onChange: (g: Gender) => void }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        borderRadius: 6,
        border: `1px solid ${C.goldFaint}`,
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {(['M', 'F'] as Gender[]).map((g) => (
        <button
          key={g}
          type="button"
          onClick={(e) => { e.stopPropagation(); onChange(g) }}
          style={{
            padding: '2px 7px',
            fontSize: 11,
            fontWeight: 600,
            background: value === g ? C.gold : 'transparent',
            color: value === g ? C.bg : C.muted,
            border: 'none',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            minHeight: 22,
            lineHeight: '16px',
          }}
        >
          {g === 'M' ? 'Varones' : 'Damas'}
        </button>
      ))}
    </div>
  )
}

export function Spinner() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
      <div
        style={{
          width: 24,
          height: 24,
          border: `2px solid ${C.goldDim}`,
          borderTopColor: C.gold,
          borderRadius: '50%',
          animation: 'course-spin 0.8s linear infinite',
        }}
      />
      <style>{`@keyframes course-spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 11,
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
        color: C.tertiary,
        padding: '8px 4px 4px',
      }}
    >
      {children}
    </div>
  )
}

// ─── Main Component ──────────────────────────────────────────────────────────
