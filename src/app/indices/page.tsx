'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Flag, Target, TrendingUp, BarChart3 } from '@/components/icons'
import { MIN_DIFERENCIALES_INDICE, WHS_TABLE_5_2 } from '@/golf/core/whs-index'
import { FONT_SIZE } from '@/lib/font-size'

/* ── Design tokens ──────────────────────────────────── */
const gold = '#C4992A'
const ivory = 'var(--text)'
const bg = 'var(--bg)'
const card = 'var(--bg-surface)'
const textMuted = 'var(--text-2)'
const textFaint = 'var(--text-3)'
const border = 'rgba(196,153,42,0.12)'
const green = '#16a34a'
const red = '#dc2626'

/* ── Reusable components ──────────────────────────────── */

function LabBadge() {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '6px',
      background: 'rgba(196,153,42,0.1)', border: `1px solid rgba(196,153,42,0.25)`,
      borderRadius: '20px', padding: '4px 12px',
      fontFamily: '"DM Mono", monospace', fontSize: FONT_SIZE.caption, fontWeight: 700,
      color: gold, letterSpacing: '0.15em', textTransform: 'uppercase' as const,
    }}>
      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: gold, animation: 'labPulse 2s ease infinite' }} />
      LABS
    </span>
  )
}

function Section({ id, title, subtitle, children }: { id?: string; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div id={id} style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', padding: '24px 20px', marginBottom: '16px' }}>
      <h2 style={{ fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.h2, fontWeight: 700, color: gold, margin: '0 0 4px', lineHeight: 1.2 }}>
        {title}
      </h2>
      {subtitle && <p style={{ fontSize: FONT_SIZE.caption, color: textFaint, margin: '0 0 16px', fontFamily: '"DM Mono", monospace', letterSpacing: '0.05em' }}>{subtitle}</p>}
      {!subtitle && <div style={{ marginBottom: '16px' }} />}
      {children}
    </div>
  )
}

function FormulaBlock({ formula, explanation }: { formula: string; explanation: string }) {
  return (
    <div style={{ background: 'rgba(196,153,42,0.06)', border: `1px solid ${border}`, borderRadius: '10px', padding: '14px 16px', margin: '12px 0' }}>
      <div style={{ fontFamily: '"DM Mono", monospace', fontSize: FONT_SIZE.caption, fontWeight: 600, color: gold, marginBottom: '6px' }}>{formula}</div>
      <div style={{ fontSize: FONT_SIZE.caption, color: textMuted, lineHeight: 1.5 }}>{explanation}</div>
    </div>
  )
}

function PgaCard({ player, moment, cpiEstimate, description, color }: { player: string; moment: string; cpiEstimate: number; description: string; color: string }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${border}`, borderRadius: '12px', padding: '16px', marginBottom: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
        <div>
          <div style={{ fontSize: FONT_SIZE.body, fontWeight: 700, color: ivory }}>{player}</div>
          <div style={{ fontSize: FONT_SIZE.caption, color: textFaint, fontFamily: '"DM Mono", monospace' }}>{moment}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: FONT_SIZE.h1, fontWeight: 700, color, fontFamily: '"DM Mono", monospace', lineHeight: 1 }}>{cpiEstimate}</div>
          <div style={{ fontSize: FONT_SIZE.caption, color: textFaint, fontFamily: '"DM Mono", monospace' }}>CPI EST.</div>
        </div>
      </div>
      <p style={{ fontSize: FONT_SIZE.caption, color: textMuted, lineHeight: 1.5, margin: 0 }}>{description}</p>
    </div>
  )
}

function GwiScenarioStep({ hole, event, gwi, delta }: { hole: number; event: string; gwi: number; delta: number }) {
  const deltaColor = delta > 0 ? green : delta < 0 ? red : textFaint
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', borderBottom: `1px solid rgba(255,255,255,0.04)` }}>
      <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(196,153,42,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <span style={{ fontFamily: '"DM Mono", monospace', fontSize: FONT_SIZE.caption, fontWeight: 700, color: gold }}>H{hole}</span>
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: FONT_SIZE.caption, color: ivory }}>{event}</div>
      </div>
      <div style={{ textAlign: 'right', minWidth: '60px' }}>
        <div style={{ fontSize: FONT_SIZE.h2, fontWeight: 700, color: gold, fontFamily: '"DM Mono", monospace' }}>{gwi}%</div>
        <div style={{ fontSize: FONT_SIZE.caption, color: deltaColor, fontWeight: 600 }}>{delta > 0 ? `+${delta}` : delta}%</div>
      </div>
    </div>
  )
}

/* ── Main page ──────────────────────────────────── */

export default function IndicesPage() {
  const [activeTab, setActiveTab] = useState<'cpi' | 'gwi' | 'indice'>('cpi')

  return (
    <div style={{ background: bg, flex: '1 0 auto', paddingBottom: '44px' }}>
      <style>{`
        @keyframes labPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
      `}</style>

      {/* ═══ HERO ═══ */}
      <div style={{ padding: '40px 20px 24px', textAlign: 'center', maxWidth: '600px', margin: '0 auto' }}>
        <LabBadge />
        <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.h1, fontWeight: 700, color: ivory, margin: '16px 0 10px', lineHeight: 1.1 }}>
          Golf Intelligence
        </h1>
        <p style={{ fontSize: FONT_SIZE.small, color: textMuted, lineHeight: 1.6, maxWidth: '400px', margin: '0 auto' }}>
          La ciencia que usan los profesionales, aplicada a tu juego amateur. Tres sistemas propietarios que transforman datos en ventaja competitiva.
        </p>
      </div>

      {/* ═══ TAB NAVIGATION ═══ */}
      <div style={{ maxWidth: '600px', margin: '0 auto', padding: '0 16px 16px' }}>
        <div style={{ display: 'flex', background: 'rgba(255,255,255,0.04)', borderRadius: '12px', padding: '3px', gap: '3px' }}>
          {([
            { key: 'cpi' as const, label: 'CPI™' },
            { key: 'gwi' as const, label: 'GWI™' },
            { key: 'indice' as const, label: 'Índice G+' },
          ]).map(tab => (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)} style={{
              flex: 1, padding: '10px', borderRadius: '10px', fontSize: FONT_SIZE.caption, fontWeight: 600,
              border: 'none', cursor: 'pointer', fontFamily: '"DM Mono", monospace',
              background: activeTab === tab.key ? gold : 'transparent',
              color: activeTab === tab.key ? bg : textFaint,
              transition: 'all 0.15s ease',
            }}>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: '600px', margin: '0 auto', padding: '0 16px' }}>

        {/* ═══════════════════════════════════════════ */}
        {/* ═══ CPI TAB ═══ */}
        {/* ═══════════════════════════════════════════ */}
        {activeTab === 'cpi' && (
          <>
            <Section title="Current Performance Index" subtitle="TU MOMENTUM EN UN NÚMERO">
              <p style={{ fontSize: FONT_SIZE.small, color: textMuted, lineHeight: 1.6, margin: '0 0 16px' }}>
                El CPI no mide tu potencial — mide <strong style={{ color: ivory }}>cómo estás jugando ahora mismo</strong>. Es la diferencia entre &quot;soy handicap 12&quot; y &quot;esta semana estoy jugando como un 8&quot;.
              </p>
              <p style={{ fontSize: FONT_SIZE.small, color: textMuted, lineHeight: 1.6, margin: '0' }}>
                Un número entre 0 y 100 que sube cuando mejoras y baja cuando no. Calculado en tiempo real con tus últimas 20 rondas.
              </p>
            </Section>

            <Section title="Si el PGA Tour tuviera CPI™" subtitle="ESTIMACIONES BASADAS EN DATOS PÚBLICOS">
              <PgaCard
                player="Tiger Woods"
                moment="Masters 2019 — La remontada"
                cpiEstimate={96}
                color={green}
                description="4 rondas consistentes (70-68-67-70), tendencia ascendente todo el torneo, varianza mínima. Su CPI habría estado en el top 1% del field."
              />
              <PgaCard
                player="Jordan Spieth"
                moment="Open Championship 2017 — Hoyo 13, última ronda"
                cpiEstimate={91}
                color={green}
                description="Venía de 5 birdies en 6 hoyos. Su tendencia intraronda habría disparado el CPI. Un momento donde el momentum era medible."
              />
              <PgaCard
                player="Rory McIlroy"
                moment="Masters 2011 — Domingo en Augusta"
                cpiEstimate={34}
                color={red}
                description="Líder por 4 al arrancar el domingo, terminó con 80. Diferencial alto, inconsistencia extrema, tendencia negativa. El CPI habría caído en cada hoyo del back nine."
              />
              <PgaCard
                player="Amateur promedio Chile"
                moment="Temporada regular — HCP 15"
                cpiEstimate={42}
                color={gold}
                description="Juega 1-2 veces por semana, tira entre 85 y 95. Buena consistencia pero diferencial alto. Con más rondas y mejor tendencia, puede subir a 55+."
              />
              <p style={{ fontSize: FONT_SIZE.caption, color: textFaint, fontStyle: 'italic', marginTop: '8px' }}>
                * Estimaciones ilustrativas basadas en datos públicos de torneos. El CPI™ es propietario de Golfers+.
              </p>
            </Section>

            <Section title="Los 4 factores del CPI™" subtitle="QUÉ MUEVE TU NÚMERO">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
                {[
                  { pts: '55', label: 'Base', desc: 'Tu diferencial promedio ponderado por recencia. Scratch = 55 pts.', icon: <Flag size={16} /> },
                  { pts: '25', label: 'Consistencia', desc: 'Menos variación entre rondas = más puntos. La desviación te penaliza.', icon: <Target size={16} /> },
                  { pts: '20', label: 'Tendencia', desc: 'Rondas recientes vs antiguas. Mejorando = más puntos.', icon: <TrendingUp size={16} /> },
                  { pts: '×1', label: 'Volumen', desc: 'Multiplicador de 0 a 1. Con 10+ rondas se desbloquea el 100%.', icon: <BarChart3 size={16} /> },
                ].map(f => (
                  <div key={f.label} style={{ background: 'rgba(255,255,255,0.03)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ fontSize: FONT_SIZE.h2, marginBottom: '6px', color: gold }}>{f.icon}</div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginBottom: '4px' }}>
                      <span style={{ fontFamily: '"DM Mono", monospace', fontSize: FONT_SIZE.stat, fontWeight: 700, color: gold }}>{f.pts}</span>
                      <span style={{ fontSize: FONT_SIZE.caption, fontWeight: 600, color: ivory }}>{f.label}</span>
                    </div>
                    <div style={{ fontSize: FONT_SIZE.caption, color: textMuted, lineHeight: 1.4 }}>{f.desc}</div>
                  </div>
                ))}
              </div>

              <FormulaBlock
                formula="CPI = (Base + Consistencia + Tendencia) × Volumen"
                explanation="Máximo teórico: 100. Para llegar necesitas: diferencial scratch, cero variación, mejora constante, y 10+ rondas. Tiger en su prime: ~96."
              />
            </Section>

            <Section title="CPI vs Índice" subtitle="¿CUÁL ES LA DIFERENCIA?">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: '10px', padding: '14px', textAlign: 'center' }}>
                  <div style={{ fontSize: FONT_SIZE.caption, color: textFaint, fontFamily: '"DM Mono", monospace', letterSpacing: '0.1em', marginBottom: '8px' }}>ÍNDICE</div>
                  <div style={{ fontSize: FONT_SIZE.statHero, fontWeight: 700, color: textMuted, fontFamily: '"DM Mono", monospace', lineHeight: 1 }}>12</div>
                  <div style={{ fontSize: FONT_SIZE.caption, color: textMuted, marginTop: '8px', lineHeight: 1.4 }}>Tu <strong>potencial</strong>. Usa tus mejores rondas. Lo que puedes hacer en un buen día.</div>
                </div>
                <div style={{ background: 'rgba(196,153,42,0.06)', borderRadius: '10px', padding: '14px', border: `1px solid ${border}`, textAlign: 'center' }}>
                  <div style={{ fontSize: FONT_SIZE.caption, color: gold, fontFamily: '"DM Mono", monospace', letterSpacing: '0.1em', marginBottom: '8px' }}>CPI™</div>
                  <div style={{ fontSize: FONT_SIZE.statHero, fontWeight: 700, color: gold, fontFamily: '"DM Mono", monospace', lineHeight: 1 }}>67</div>
                  <div style={{ fontSize: FONT_SIZE.caption, color: textMuted, marginTop: '8px', lineHeight: 1.4 }}>Tu <strong>realidad hoy</strong>. Usa todas tus rondas recientes. Cómo estás jugando <em>ahora</em>.</div>
                </div>
              </div>
              <p style={{ fontSize: FONT_SIZE.caption, color: textMuted, lineHeight: 1.5, margin: 0 }}>
                Puedes tener handicap 12 y CPI 35 (mal momento). O handicap 15 y CPI 72 (estás en racha). tAIger+ usa ambos para entender dónde estás parado.
              </p>
            </Section>
          </>
        )}

        {/* ═══════════════════════════════════════════ */}
        {/* ═══ GWI TAB ═══ */}
        {/* ═══════════════════════════════════════════ */}
        {activeTab === 'gwi' && (
          <>
            <Section title="Golf Win Index" subtitle="PROBABILIDAD DE GANAR EN TIEMPO REAL">
              <p style={{ fontSize: FONT_SIZE.small, color: textMuted, lineHeight: 1.6, margin: '0 0 16px' }}>
                El GWI responde una sola pregunta: <strong style={{ color: ivory }}>&quot;¿cuánta chance tengo de ganar esta ronda?&quot;</strong> Cambia hoyo a hoyo. Cuando la ronda termina, desaparece. Es pura tensión en tiempo real.
              </p>
              <p style={{ fontSize: FONT_SIZE.small, color: textMuted, lineHeight: 1.6, margin: '0' }}>
                Funciona con 2 jugadores o con 100. El modelo matemático es el mismo que usan las casas de apuestas para el PGA Tour, adaptado al golf amateur.
              </p>
            </Section>

            <Section title="Una ronda entre amigos — hoyo a hoyo" subtitle="ESCENARIO: 4 JUGADORES, LOS LEONES, PAR 72">
              <p style={{ fontSize: FONT_SIZE.caption, color: textMuted, lineHeight: 1.5, margin: '0 0 12px' }}>
                Sigue el GWI de <strong style={{ color: gold }}>Martín (HCP 14)</strong> durante una ronda real:
              </p>
              <GwiScenarioStep hole={1} event="Par. Todos pares. Arranca parejo." gwi={25} delta={0} />
              <GwiScenarioStep hole={3} event="Birdie en par 5. Toma la punta." gwi={34} delta={9} />
              <GwiScenarioStep hole={6} event="Tres pares seguidos. Consistente." gwi={38} delta={4} />
              <GwiScenarioStep hole={9} event="OUT: 38 (-1). Líder por 2." gwi={52} delta={14} />
              <GwiScenarioStep hole={12} event="Triple bogey en par 3. Desastre." gwi={28} delta={-24} />
              <GwiScenarioStep hole={14} event="Birdie. Se recupera." gwi={41} delta={13} />
              <GwiScenarioStep hole={17} event="Par. Segundo lugar a 1 golpe." gwi={35} delta={-6} />
              <GwiScenarioStep hole={18} event="Birdie en el 18. GANA por 1." gwi={100} delta={65} />
              <p style={{ fontSize: FONT_SIZE.caption, color: gold, fontWeight: 600, textAlign: 'center', marginTop: '12px' }}>
                De 25% a 100% en 18 hoyos. Esa es la historia que el GWI cuenta.
              </p>
            </Section>

            <Section title="La matemática detrás" subtitle="MODELO BRADLEY-TERRY ADAPTADO">
              <FormulaBlock
                formula="σ(hoyo) = 1.50 + 0.085 × HCP + 0.0012 × HCP²"
                explanation="Varianza esperada por hoyo. Un scratch varía ~1.5 strokes. Un HCP 20 varía ~3.7. A mayor handicap, más impredecible el resultado."
              />
              <FormulaBlock
                formula="σ(total) = √(hoyos restantes) × σ(hoyo)"
                explanation="La incertidumbre crece con la raíz cuadrada de los hoyos que faltan. Con 9 por jugar: mucho puede pasar. Con 2: el líder casi siempre gana."
              />
              <div style={{ margin: '16px 0', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: '10px' }}>
                <div style={{ fontSize: FONT_SIZE.caption, color: ivory, lineHeight: 1.8 }}>
                  <strong style={{ color: gold }}>En la práctica:</strong> Si vas -2 después de 9 hoyos contra 3 amigos HCP 15, tu GWI es ~55%. Parece poco, pero quedan 9 hoyos de incertidumbre. Un triple bogey cambia todo.<br/><br/>
                  <strong style={{ color: gold }}>Dato PGA:</strong> En el Masters 2023, los líderes después del hoyo 9 del domingo ganaron solo el 61% de las veces. El back nine de Augusta es otro torneo.
                </div>
              </div>
            </Section>

            <Section title="¿Por qué desaparece?" subtitle="DISEÑO INTENCIONAL">
              <p style={{ fontSize: FONT_SIZE.small, color: textMuted, lineHeight: 1.6, margin: '0' }}>
                El GWI solo existe mientras la ronda está activa. No se guarda, no se acumula, no aparece en tu perfil. Es <strong style={{ color: ivory }}>tensión pura del momento</strong> — como el latido del corazón durante una competencia. Cuando termina, lo único que queda es el resultado. Y la historia que vas a contar.
              </p>
            </Section>
          </>
        )}

        {/* ═══════════════════════════════════════════ */}
        {/* ═══ ÍNDICE G+ TAB ═══ */}
        {/* ═══════════════════════════════════════════ */}
        {activeTab === 'indice' && (
          <>
            <Section title="Índice Golfers+" subtitle="TU ÍNDICE CALCULADO CON FÓRMULA USGA">
              <p style={{ fontSize: FONT_SIZE.small, color: textMuted, lineHeight: 1.6, margin: '0 0 16px' }}>
                La misma fórmula que usa la USGA para calcular el World Handicap System, aplicada a tus rondas reales en Golfers+. Coexiste con tu índice de Federación — la app nunca toca tu número oficial.
              </p>
              <p style={{ fontSize: FONT_SIZE.small, color: textMuted, lineHeight: 1.6, margin: '0' }}>
                Si tu Federación dice 15.4 (calculado hace 6 meses) pero tu Índice Golfers+ dice 12.1, significa que <strong style={{ color: ivory }}>estás jugando mejor de lo que tu número oficial refleja</strong>. El tAIger+ usa esa diferencia para calibrar tu coaching.
              </p>
            </Section>

            <Section title="La fórmula paso a paso" subtitle="WORLD HANDICAP SYSTEM">
              <FormulaBlock
                formula="Diferencial = (Gross - Course Rating) × 113 / Slope"
                explanation="Cada ronda se convierte en un diferencial que normaliza la dificultad de la cancha. 113 es el slope estándar. Así un 82 en Los Leones (slope 113) y un 85 en Santo Domingo (slope 128) son comparables."
              />

              <div style={{ margin: '16px 0 8px', fontSize: FONT_SIZE.caption, fontWeight: 600, color: ivory }}>Tabla WHS: cuántos diferenciales usar</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '16px' }}>
                {WHS_TABLE_5_2.map(t => ({
                  rondas: t.from === t.to ? `${t.from}` : `${t.from}-${t.to}`,
                  usar: `${t.best} ${t.best === 1 ? 'mejor' : 'mejores'}${t.adjustment ? ` − ${Math.abs(t.adjustment).toFixed(1)}` : ''}`,
                })).map(row => (
                  <div key={row.rondas} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px' }}>
                    <span style={{ fontSize: FONT_SIZE.caption, color: textMuted }}>{row.rondas} rondas</span>
                    <span style={{ fontSize: FONT_SIZE.caption, color: gold, fontWeight: 600 }}>{row.usar}</span>
                  </div>
                ))}
              </div>

              <FormulaBlock
                formula="Índice = Promedio(mejores N) + ajuste"
                explanation="Con 3, 4 o 6 rondas el WHS resta 2.0, 1.0 y 1.0 al promedio; con cualquier otra cantidad el índice es el promedio de tus mejores diferenciales."
              />
            </Section>

            <Section title="Ejemplo real" subtitle="JUGADOR HCP 14 — 12 RONDAS">
              <div style={{ padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: '10px', marginBottom: '12px' }}>
                <div style={{ fontSize: FONT_SIZE.caption, color: ivory, lineHeight: 1.8 }}>
                  <strong style={{ color: gold }}>12 rondas → usar 4 mejores diferenciales</strong><br/>
                  Diferenciales ordenados: <span style={{ fontFamily: '"DM Mono", monospace', color: green }}>11.2, 12.8, 13.1, 14.0</span><span style={{ color: textFaint }}>, 15.3, 16.1, 17.4, 18.2, 19.0, 20.1, 21.5, 23.8</span><br/><br/>
                  Promedio mejores 4: (11.2 + 12.8 + 13.1 + 14.0) / 4 = <strong style={{ color: gold }}>12.78</strong><br/>
                  Índice: 12.78 redondeado a un decimal = <strong style={{ color: gold, fontSize: FONT_SIZE.body }}>12.8</strong>
                </div>
              </div>
              <p style={{ fontSize: FONT_SIZE.caption, color: textFaint, lineHeight: 1.5, margin: 0 }}>
                Necesitas mínimo {MIN_DIFERENCIALES_INDICE} rondas válidas (de 9 o 18 hoyos, con slope y rating de la cancha) para activar tu Índice Golfers+. Se recalcula automáticamente cada vez que registras una ronda.
              </p>
            </Section>
          </>
        )}

        {/* ═══ CTA ═══ */}
        <div style={{ textAlign: 'center', marginTop: '24px' }}>
          <Link href="/perfil" style={{
            display: 'inline-block', background: gold, color: bg,
            padding: '14px 32px', borderRadius: '12px', fontSize: FONT_SIZE.body, fontWeight: 700,
            textDecoration: 'none',
          }}>
            Ver mis índices
          </Link>
          <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'center', gap: '16px' }}>
            <Link href="/demo" style={{ fontSize: FONT_SIZE.caption, color: textFaint, textDecoration: 'none' }}>Ver perfil demo</Link>
            <Link href="/register" style={{ fontSize: FONT_SIZE.caption, color: gold, textDecoration: 'none', fontWeight: 600 }}>Crear cuenta gratis</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
