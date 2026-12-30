// Dibujos de apoyo de las guías de importación. Van `aria-hidden`: el paso lo explica su texto.
// El teléfono es un aparato: su pantalla es oscura en los dos temas, por eso usa blancos fijos.

function CameraIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  )
}

/* ───────────────────────────────────────────────────────────
   CSS Illustrations — Phone frame components
   ─────────────────────────────────────────────────────────── */

function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div aria-hidden style={{
      width: 140, height: 260,
      border: '3px solid var(--surface-border-strong)',
      borderRadius: 24,
      background: 'var(--bg-deep)',
      overflow: 'hidden',
      position: 'relative',
      margin: '16px auto 0',
    }}>
      {/* Notch */}
      <div style={{
        width: 60, height: 6,
        background: 'rgba(255,255,255,0.1)',
        borderRadius: 3,
        margin: '8px auto 6px',
      }} />
      {children}
    </div>
  )
}

/** Step 1: Garmin Golf activity list with animated tap */
export function PhoneActivityList() {
  return (
    <PhoneFrame>
      <div style={{ padding: '0 10px' }}>
        {/* App title */}
        <div style={{
          fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.7)',
          textAlign: 'center', marginBottom: 8, letterSpacing: '0.05em',
        }}>
          GARMIN GOLF
        </div>
        {/* Activity list */}
        {[0.6, 0.5, 0.45, 0.55, 0.5, 0.4].map((w, i) => (
          <div key={i} style={{
            position: 'relative',
            height: 22,
            marginBottom: 6,
            borderRadius: 4,
            background: i === 2 ? 'rgba(196,153,42,0.2)' : 'rgba(255,255,255,0.06)',
            border: i === 2 ? '1px solid rgba(196,153,42,0.35)' : '1px solid transparent',
            display: 'flex', alignItems: 'center', padding: '0 6px', gap: 4,
          }}>
            {/* Fake flag icon */}
            <div style={{
              width: 6, height: 6, borderRadius: 1,
              background: i === 2 ? 'var(--brand)' : 'rgba(255,255,255,0.15)',
            }} />
            {/* Fake text bar */}
            <div style={{
              height: 4, borderRadius: 2,
              width: `${w * 100}%`,
              background: i === 2 ? 'rgba(196,153,42,0.5)' : 'rgba(255,255,255,0.1)',
            }} />
          </div>
        ))}
        {/* Animated finger tap indicator on the highlighted row */}
        <div style={{
          position: 'absolute',
          left: '50%', top: 98,
          width: 18, height: 18,
          borderRadius: '50%',
          background: 'rgba(196,153,42,0.35)',
          border: '2px solid rgba(196,153,42,0.6)',
          pointerEvents: 'none',
        }} />
      </div>
    </PhoneFrame>
  )
}

/** Step 2: Scorecard grid view */
export function PhoneScorecardView() {
  const holeScores = [4, 5, 3, 4, 5, 4, 3, 5, 4]
  return (
    <PhoneFrame>
      <div style={{ padding: '0 8px' }}>
        {/* Tab bar */}
        <div style={{ display: 'flex', gap: 2, marginBottom: 8 }}>
          {['Resumen', 'Scorecard', 'Stats'].map((t, i) => (
            <div key={t} style={{
              flex: 1, textAlign: 'center',
              fontSize: 7, padding: '4px 0',
              color: i === 1 ? 'var(--brand)' : 'rgba(255,255,255,0.35)',
              fontWeight: i === 1 ? 700 : 400,
              borderBottom: i === 1 ? '2px solid var(--brand)' : '2px solid transparent',
            }}>
              {t}
            </div>
          ))}
        </div>
        {/* Hole numbers row */}
        <div style={{ display: 'flex', gap: 1, marginBottom: 3 }}>
          {[1,2,3,4,5,6,7,8,9].map(h => (
            <div key={h} style={{
              flex: 1, textAlign: 'center',
              fontSize: 6, color: 'rgba(255,255,255,0.3)',
              fontWeight: 600,
            }}>
              {h}
            </div>
          ))}
        </div>
        {/* Par row */}
        <div style={{ display: 'flex', gap: 1, marginBottom: 3 }}>
          {[4,5,3,4,5,4,3,5,4].map((p, i) => (
            <div key={i} style={{
              flex: 1, textAlign: 'center',
              fontSize: 6, color: 'rgba(255,255,255,0.2)',
            }}>
              {p}
            </div>
          ))}
        </div>
        {/* Score row */}
        <div style={{ display: 'flex', gap: 1, marginBottom: 6 }}>
          {holeScores.map((s, i) => (
            <div key={i} style={{
              flex: 1, textAlign: 'center',
              fontSize: 8, fontWeight: 700,
              color: 'rgba(255,255,255,0.7)',
              background: 'rgba(255,255,255,0.04)',
              borderRadius: 2, padding: '3px 0',
            }}>
              {s}
            </div>
          ))}
        </div>
        {/* Back 9 label */}
        <div style={{ display: 'flex', gap: 1, marginBottom: 3 }}>
          {[10,11,12,13,14,15,16,17,18].map(h => (
            <div key={h} style={{
              flex: 1, textAlign: 'center',
              fontSize: 6, color: 'rgba(255,255,255,0.3)',
              fontWeight: 600,
            }}>
              {h}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 1, marginBottom: 3 }}>
          {[4,4,3,5,4,4,3,5,4].map((p, i) => (
            <div key={i} style={{
              flex: 1, textAlign: 'center',
              fontSize: 6, color: 'rgba(255,255,255,0.2)',
            }}>
              {p}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 1 }}>
          {[5,4,3,6,4,5,3,4,5].map((s, i) => (
            <div key={i} style={{
              flex: 1, textAlign: 'center',
              fontSize: 8, fontWeight: 700,
              color: 'rgba(255,255,255,0.7)',
              background: 'rgba(255,255,255,0.04)',
              borderRadius: 2, padding: '3px 0',
            }}>
              {s}
            </div>
          ))}
        </div>
        {/* Total */}
        <div style={{
          textAlign: 'center', marginTop: 10,
          fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.6)',
        }}>
          Total: 78
        </div>
      </div>
    </PhoneFrame>
  )
}

/** Step 3: Screenshot action */
export function PhoneScreenshot() {
  return (
    <PhoneFrame>
      <div style={{ padding: '0 8px' }}>
        {/* Simplified scorecard preview */}
        <div style={{
          fontSize: 7, color: 'rgba(255,255,255,0.4)',
          textAlign: 'center', marginBottom: 6, fontWeight: 600,
        }}>
          Scorecard
        </div>
        {/* Mini grid */}
        {[0,1,2].map(row => (
          <div key={row} style={{ display: 'flex', gap: 2, marginBottom: 4 }}>
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} style={{
                flex: 1, height: 10, borderRadius: 2,
                background: 'rgba(255,255,255,0.06)',
              }} />
            ))}
          </div>
        ))}
      </div>
      {/* Camera icon sliding in */}
      <div style={{
        position: 'absolute', top: 10, right: 10,
      }}>
        <CameraIcon />
      </div>
    </PhoneFrame>
  )
}
