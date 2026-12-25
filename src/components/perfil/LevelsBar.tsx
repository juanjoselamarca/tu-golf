'use client'

import { NIVELES_ORDEN } from '@/golf/stats/categoria'
import { FONT_SIZE } from '@/lib/font-size'
import type { Nivel } from '@/lib/mi-golf/types'

/**
 * LevelsBar — Carta de membresía Golfers+
 *
 * Línea continua con 5 markers (Novato → Scratch). El marker actual
 * y los pasados van llenos; los futuros son open rings.
 * Subtítulo editorial muestra los golpes hasta el siguiente nivel.
 *
 * Diseño premium 2026-04-27 (sin glow neón y con alturas parejas). Usar este en /perfil.
 */

// Paleta por tokens de tema — la carta sigue el modo claro/oscuro como el resto
// de las cards de /perfil (CpiCard, AccountSection usan var(--bg-surface)).
// Antes hardcodeaba blanco + grises light → en dark mode la carta salía blanca
// sobre fondo oscuro (bug inbox 73e4d312 "fondo blanco en modo dark").
const GOLD = 'var(--brand-on-bg)'
const GOLD_BG = '#c4992a'
const TEXT = 'var(--text)'
const TEXT_2 = 'var(--text-2)'
const TRACK = 'var(--border)'
const RING = 'var(--border)'

export function LevelsBar({ nivel }: { nivel: Nivel }) {
  const currentIdx = NIVELES_ORDEN.indexOf(nivel.nombre)
  const total = NIVELES_ORDEN.length

  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid rgba(196,153,42,0.18)',
        borderRadius: '16px',
        padding: '20px 20px 24px',
        marginBottom: '18px',
        animation: 'lvlbarIn 480ms ease-out both',
      }}
    >
      {/* Eyebrow */}
      <div
        style={{
          fontSize: '13px',
          fontWeight: 600,
          color: TEXT_2,
          marginBottom: '8px',
        }}
      >
        {/* La categoría sale del índice oficial (profiles.indice), no del Golfers+. */}
        Tu categoría
      </div>

      {/* Hero del nivel */}
      <div
        style={{
          fontSize: FONT_SIZE.stat,
          fontWeight: 600,
          color: TEXT,
          lineHeight: 1.05,
          letterSpacing: '-0.01em',
          marginBottom: '4px',
        }}
      >
        {nivel.nombre}
      </div>

      {/* Subtítulo editorial */}
      {nivel.nombre_siguiente && nivel.golpes_hasta_siguiente != null ? (
        <div style={{ fontSize: '13px', color: TEXT_2, marginBottom: '28px', lineHeight: 1.5 }}>
          Faltan{' '}
          <span
            className="num"
            style={{
              fontWeight: 600,
              color: TEXT,
            }}
          >
            {nivel.golpes_hasta_siguiente.toFixed(1)}
          </span>{' '}
          golpes para pasar a <strong style={{ color: TEXT }}>{nivel.nombre_siguiente}</strong>
        </div>
      ) : (
        <div style={{ fontSize: '13px', color: TEXT_2, marginBottom: '28px', lineHeight: 1.5 }}>
          Estás en el nivel más alto de Golfers+.
        </div>
      )}

      {/* Track + markers */}
      <div style={{ position: 'relative', height: '36px' }}>
        {/* Línea horizontal continua */}
        <div
          style={{
            position: 'absolute',
            top: '12px',
            left: '6px',
            right: '6px',
            height: '2px',
            background: TRACK,
            borderRadius: '1px',
          }}
        />
        {/* Línea progreso (gold) hasta el current */}
        <div
          style={{
            position: 'absolute',
            top: '12px',
            left: '6px',
            width: total > 1 ? `calc((100% - 12px) * ${currentIdx} / ${total - 1})` : '0',
            height: '2px',
            background: GOLD_BG,
            borderRadius: '1px',
            transformOrigin: 'left center',
            animation: 'lvlbarFill 720ms ease-out both',
          }}
        />

        {/* 5 markers distribuidos uniformemente */}
        {NIVELES_ORDEN.map((n, i) => {
          const isPast = i < currentIdx
          const isCurrent = i === currentIdx
          const leftPct = total > 1 ? `calc(${(i / (total - 1)) * 100}% - 6px)` : '0'

          return (
            <div
              key={n}
              style={{
                position: 'absolute',
                top: '0',
                left: leftPct,
                width: '12px',
                height: '12px',
                marginTop: '6px',
              }}
            >
              {/* Dot/ring */}
              <div
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  background: isPast || isCurrent ? GOLD_BG : 'var(--bg-surface)',
                  border: isPast || isCurrent ? 'none' : `1.5px solid ${RING}`,
                  position: 'relative',
                  zIndex: 1,
                }}
              />
              {/* Tooltip "Estás aquí" sobre el current — solo desktop, evita clutter en mobile */}
              {isCurrent && (
                <div
                  className="lvlbar-tooltip"
                  style={{
                    position: 'absolute',
                    bottom: '20px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    fontSize: FONT_SIZE.caption,
                    color: TEXT_2,
                    whiteSpace: 'nowrap',
                    pointerEvents: 'none',
                    animation: 'lvlbarTooltip 600ms ease-out 480ms both',
                  }}
                >
                  Estás aquí
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Cada etiqueta va centrada bajo su marcador; las de los extremos, alineadas al borde. */}
      <div style={{ position: 'relative', height: '18px', fontSize: FONT_SIZE.caption, lineHeight: '18px' }}>
        {NIVELES_ORDEN.map((n, i) => {
          const isCurrent = i === currentIdx
          // En pantallas angostas no caben las cinco: queda la actual y los extremos que no la pisan.
          const esExtremo = i === 0 || i === total - 1
          const seOcultaAngosto = !isCurrent && (!esExtremo || Math.abs(i - currentIdx) === 1)
          return (
            <span
              key={n}
              className={seOcultaAngosto ? 'lvlbar-label-angosto' : undefined}
              style={{
                position: 'absolute',
                whiteSpace: 'nowrap',
                ...(i === 0 ? { left: '-6px' }
                  : i === total - 1 ? { right: '-6px' }
                  : { left: `${(i / (total - 1)) * 100}%`, transform: 'translateX(-50%)' }),
                color: isCurrent ? GOLD : TEXT_2,
                fontWeight: isCurrent ? 600 : 500,
              }}
            >
              {n}
            </span>
          )
        })}
      </div>

      <style>{`
        @keyframes lvlbarIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes lvlbarFill {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @keyframes lvlbarTooltip {
          from { opacity: 0; transform: translateX(-50%) translateY(4px); }
          to { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
        @media (max-width: 380px) {
          .lvlbar-tooltip { display: none; }
          .lvlbar-label-angosto { display: none; }
        }
      `}</style>
    </div>
  )
}
