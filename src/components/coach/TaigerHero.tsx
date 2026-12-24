'use client'

import { useEffect, useState, useCallback } from 'react'
import Image from 'next/image'
import { FONT_SIZE } from '@/lib/font-size'
import { TaigerWordmark } from '@/components/coach/TaigerWordmark'

const SLIDES = [
  { src: '/images/taiger/taiger-domingo.png', pos: '50% 10%', label: 'Coach' },
  { src: '/images/taiger/tiger-otros.png', pos: '12% 15%', label: 'Analyst' },
  { src: '/images/taiger/taiger-zen.png', pos: '50% 15%', label: 'Mental' },
  { src: '/images/taiger/tager-swing.png', pos: '50% 10%', label: 'Swing' },
  { src: '/images/taiger/tiger-standar.png', pos: '50% 8%', label: 'Pro' },
]

const INTERVAL = 5000

export function TaigerHero({ subtitle }: { subtitle?: string }) {
  const [mounted, setMounted] = useState(false)
  const [current, setCurrent] = useState(0)

  useEffect(() => { setMounted(true) }, [])

  const advance = useCallback(() => {
    setCurrent(prev => (prev + 1) % SLIDES.length)
  }, [])

  useEffect(() => {
    if (!mounted) return
    const timer = setInterval(advance, INTERVAL)
    return () => clearInterval(timer)
  }, [mounted, advance])

  return (
    <>
      <style>{`
        @keyframes heroEntry {
          0% { opacity: 0; transform: scale(1.06); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes textUp {
          0% { opacity: 0; transform: translateY(16px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes glowBreath {
          0%, 100% { box-shadow: 0 0 24px rgba(196,153,42,0.06); }
          50% { box-shadow: 0 0 48px rgba(196,153,42,0.14); }
        }
        .taiger-hero-img { height: 240px; }
        .taiger-hero-brand { margin-top: -56px; padding: 0 24px 20px; }
        .taiger-hero-card { margin-bottom: 28px; }
        @media (max-width: 640px) {
          .taiger-hero-img { height: 130px; }
          .taiger-hero-brand { margin-top: -38px; padding: 0 18px 14px; }
          .taiger-hero-card { margin-bottom: 16px; }
        }
      `}</style>
      <div className="taiger-hero-card" style={{
        position: 'relative',
        borderRadius: 20,
        overflow: 'hidden',
        background: 'var(--bg)',
        border: '1px solid rgba(196,153,42,0.1)',
        animation: mounted ? 'glowBreath 6s ease-in-out infinite' : 'none',
      }}>
        {/* Image carousel — crossfade */}
        <div className="taiger-hero-img" style={{
          position: 'relative',
          width: '100%',
          overflow: 'hidden',
          animation: mounted ? 'heroEntry 0.8s ease-out both' : 'none',
        }}>
          {SLIDES.map((slide, i) => (
            <div
              key={slide.src}
              style={{
                position: 'absolute', inset: 0,
                opacity: i === current ? 1 : 0,
                transition: 'opacity 1.2s ease-in-out',
              }}
            >
              <Image
                src={slide.src}
                alt={`tAIger+ ${slide.label}`}
                fill
                style={{
                  objectFit: 'cover',
                  objectPosition: slide.pos,
                }}
                sizes="(max-width: 640px) 100vw, 640px"
                priority={i === 0}
              />
            </div>
          ))}

          {/* Gradient overlay */}
          <div style={{
            position: 'absolute', bottom: 0, left: 0, right: 0,
            height: '65%',
            background: 'linear-gradient(to top, var(--bg) 0%, color-mix(in srgb, var(--bg) 80%, transparent) 35%, transparent 100%)',
            pointerEvents: 'none',
            zIndex: 1,
          }} />
        </div>

        {/* Brand + dots */}
        <div className="taiger-hero-brand" style={{
          position: 'relative',
          zIndex: 2,
        }}>
          <h2 style={{
            fontSize: FONT_SIZE.h1,
            color: 'var(--text)', margin: 0,
            animation: mounted ? 'textUp 0.6s ease-out 0.4s both' : 'none',
          }}>
            <TaigerWordmark />
          </h2>
          {subtitle && (
            <p style={{
              color: 'var(--text-2)', fontSize: FONT_SIZE.caption, margin: '6px 0 0',
              animation: mounted ? 'textUp 0.6s ease-out 0.6s both' : 'none',
            }}>
              {subtitle}
            </p>
          )}

          {/* Slide indicators */}
          <div style={{
            display: 'flex', gap: 0, marginTop: 6,
            animation: mounted ? 'textUp 0.6s ease-out 0.8s both' : 'none',
          }}>
            {SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setCurrent(i)}
                aria-label={`Ver imagen ${i + 1} de ${SLIDES.length}`}
                aria-current={i === current ? 'true' : undefined}
                // El botón es el área táctil (44×44 declarada acá); el punto es el span de adentro,
                // pegado al borde izquierdo para alinear con el título.
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-start', minHeight: 44, minWidth: 44, padding: 0, background: 'transparent', border: 'none', cursor: 'pointer' }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    display: 'block', width: i === current ? 20 : 6, height: 6, borderRadius: 3,
                    // ≥3:1 en ambos temas (WCAG 1.4.11): activo 4,8–7,4:1; inactivo al 80 % ≈3,4–4,6:1. El activo se distingue además por el ancho (20 vs 6 px).
                    backgroundColor: i === current ? 'var(--brand-on-bg)' : 'color-mix(in srgb, var(--brand-on-bg) 80%, transparent)',
                    transition: 'all 0.4s ease',
                  }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
