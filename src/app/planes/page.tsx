'use client'

import { Suspense, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { MasterCodeActivator } from '@/components/billing/MasterCodeActivator'
import { addToast } from '@/hooks/useToast'
import { useEntitlement } from '@/hooks/useEntitlement'
import { esPlanPago } from '@/golf/billing/nombre-de-plan'
import { destinoDeVolverDePlanes } from '@/lib/planes-url'
import { FONT_SIZE } from '@/lib/font-size'
import { Button } from '@/components/ui/Button'
import { Toggle } from '@/components/ui/Toggle'

/* ─── constants ─── */

const MONTHLY_PRICE = '$4.990'
const YEARLY_PRICE = '$34.990'
const YEARLY_MONTHLY_EQUIV = '$2.916'

const FREE_FEATURES = [
  'Todos los formatos gross',
  'Scoring completo',
  'Índice Golfers+',
  'Import de rondas',
  'Leaderboard en vivo',
  'Historial básico',
  'Perfil y ranking',
]

const PRO_FEATURES = [
  'Todo lo de Gratis',
  'Coach tAIger+ con IA',
  'Plan de mejora personalizado',
  'Detección de patrones',
  'Golf Win Index',
  'Historial avanzado',
  'Modos neto avanzados',
  'Herramientas de organizador',
  'Share cards premium',
]

/* ─── shared inline-style fragments ─── */

const PLAYFAIR = '"Playfair Display", serif'
const DM_SANS = '"DM Sans", sans-serif'

// Follows the theme: the installed iOS app paints its status bar with the page --bg, so an always-dark /planes
// showed a light bar on top in light theme.
const TEXT_PRIMARY = 'var(--text)'
const TEXT_SECONDARY = 'var(--text-2)'
const TEXT_TERTIARY = 'var(--text-3)'
const GOLD = 'var(--brand)'
const BG = 'var(--bg)'

const VOLVER_STYLE: CSSProperties = {
  color: TEXT_SECONDARY,
  textDecoration: 'none',
  fontSize: FONT_SIZE.small,
  fontWeight: 400,
  letterSpacing: '0.01em',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 44,
}

/** "Volver" a la pantalla de origen (`?volver=`, ver planesUrl); sin origen, al dashboard. */
function VolverLink() {
  const volver = useSearchParams().get('volver')
  return <Link href={destinoDeVolverDePlanes(volver)} style={VOLVER_STYLE}>← Volver</Link>
}

/** Marca la tarjeta del plan que el usuario tiene hoy. */
function PlanActual() {
  return (
    <button
      disabled
      style={{
        width: '100%',
        height: 48,
        marginTop: 24,
        borderRadius: 12,
        border: '1px solid var(--surface-border-strong)',
        background: 'transparent',
        color: TEXT_SECONDARY,
        fontFamily: DM_SANS,
        fontSize: FONT_SIZE.body,
        fontWeight: 400,
        cursor: 'default',
        letterSpacing: '0.01em',
      }}
    >
      Plan actual
    </button>
  )
}

/**
 * Qué tarjeta lleva «Plan actual»: la del plan REAL. Antes estaba fija en Gratis, también para quien ya era PRO.
 * `null` = no se sabe (sin sesión, o sin señal: `getUser` sin red responde «sin usuario»): ninguna tarjeta lo afirma.
 * Con el paywall prendido, un plan pago cancelado o en pausa no da acceso y cuenta como Gratis; con el paywall
 * apagado `allowed` es siempre `true` y cuenta como pago.
 */
function usePlanActual(): 'cargando' | 'gratis' | 'pago' | null {
  const { tier, allowed, loading, signedIn } = useEntitlement('coach-plan')
  if (loading) return 'cargando'
  if (tier === null || !signedIn) return null
  return esPlanPago(tier) && allowed ? 'pago' : 'gratis'
}

/* ─── component ─── */

export default function PlanesPage() {
  const [yearly, setYearly] = useState(true)
  const plan = usePlanActual()

  return (
    <div
      style={{
        background: BG,
        minHeight: '100dvh',
        color: TEXT_PRIMARY,
        fontFamily: DM_SANS,
        fontWeight: 400,
        WebkitFontSmoothing: 'antialiased',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <Suspense><MasterCodeActivator /></Suspense>

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          maxWidth: 480,
          margin: '0 auto',
          padding: '0 16px',
          paddingBottom: 32,
        }}
      >
        {/* ── Back link ── */}
        <div style={{ paddingTop: 16, paddingBottom: 32 }}>
          <Suspense fallback={<Link href="/dashboard" style={VOLVER_STYLE}>← Volver</Link>}>
            <VolverLink />
          </Suspense>
        </div>

        {/* ── Hero ── */}
        <div style={{ marginBottom: 32 }}>
          <h1
            style={{
              fontFamily: PLAYFAIR,
              fontSize: FONT_SIZE.h1,
              fontWeight: 600,
              letterSpacing: '-0.035em',
              lineHeight: 1.05,
              margin: 0,
              color: TEXT_PRIMARY,
            }}
          >
            Tu mejor golf
            <br />
            empieza acá
          </h1>
          <p
            style={{
              fontSize: FONT_SIZE.body,
              fontWeight: 400,
              color: TEXT_SECONDARY,
              margin: 0,
              marginTop: 16,
              lineHeight: 1.5,
            }}
          >
            Pro incluye coach con IA, patrones, índices avanzados y más.
          </p>
        </div>

        {/* ── Toggle mensual/anual ── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            marginBottom: 32,
          }}
        >
          <span
            style={{
              fontSize: FONT_SIZE.small,
              fontWeight: 400,
              color: !yearly ? TEXT_PRIMARY : TEXT_SECONDARY,
              transition: 'color 0.2s',
            }}
          >
            Mensual
          </span>
          <Toggle
            checked={yearly}
            onChange={setYearly}
            ariaLabel={yearly ? 'Cambiar a plan mensual' : 'Cambiar a plan anual'}
          />
          <span
            style={{
              fontSize: FONT_SIZE.small,
              fontWeight: 400,
              color: yearly ? TEXT_PRIMARY : TEXT_SECONDARY,
              transition: 'color 0.2s',
            }}
          >
            Anual
          </span>
          {yearly && (
            <span
              style={{
                fontSize: FONT_SIZE.caption,
                fontWeight: 500,
                color: 'var(--brand-on-bg)',
                letterSpacing: '0.02em',
              }}
            >
              Ahorra 42%
            </span>
          )}
        </div>

        {/* ── Plan Gratis ── */}
        <section style={{ marginBottom: 32 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <h2
              style={{
                fontSize: FONT_SIZE.h2,
                fontWeight: 600,
                margin: 0,
                color: TEXT_PRIMARY,
              }}
            >
              Gratis
            </h2>
            <span
              className="num"
              style={{
                fontSize: FONT_SIZE.stat,
                fontWeight: 600,
                color: TEXT_PRIMARY,
              }}
            >
              $0
            </span>
          </div>
          <p
            style={{
              fontSize: FONT_SIZE.small,
              color: TEXT_SECONDARY,
              margin: 0,
              marginBottom: 24,
              lineHeight: 1.5,
            }}
          >
            Todo lo esencial para registrar tus rondas.
          </p>

          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {FREE_FEATURES.map((f) => (
              <li
                key={f}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  fontSize: FONT_SIZE.small,
                  fontWeight: 400,
                  color: TEXT_SECONDARY,
                  paddingTop: 8,
                  paddingBottom: 8,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: 'var(--surface-border-strong)',
                    flexShrink: 0,
                  }}
                />
                {f}
              </li>
            ))}
          </ul>

          {/* Sin botón se reserva su alto: la sección Pro no salta al resolverse el plan. */}
          {plan === 'gratis' ? <PlanActual /> : <div style={{ height: 48, marginTop: 24 }} />}
        </section>

        {/* ── Hairline separator ── */}
        <div
          style={{
            height: 1,
            background: 'var(--surface-border)',
            marginBottom: 32,
          }}
        />

        {/* ── Plan Pro ── */}
        <section style={{ marginBottom: 32 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <h2
              style={{
                fontSize: FONT_SIZE.h2,
                fontWeight: 600,
                margin: 0,
                color: TEXT_PRIMARY,
              }}
            >
              Pro
            </h2>
            <div style={{ textAlign: 'right' }}>
              <span
                className="num"
                style={{
                  fontSize: FONT_SIZE.stat,
                  fontWeight: 600,
                  color: TEXT_PRIMARY,
                }}
              >
                {yearly ? YEARLY_PRICE : MONTHLY_PRICE}
              </span>
              <span
                style={{
                  fontSize: FONT_SIZE.caption,
                  color: TEXT_SECONDARY,
                  marginLeft: 4,
                }}
              >
                /{yearly ? 'año' : 'mes'}
              </span>
            </div>
          </div>
          {yearly && (
            <p
              className="num"
              style={{
                fontSize: FONT_SIZE.caption,
                color: TEXT_SECONDARY,
                margin: 0,
                marginBottom: 4,
                textAlign: 'right',
              }}
            >
              {YEARLY_MONTHLY_EQUIV}/mes
            </p>
          )}
          <p
            style={{
              fontSize: FONT_SIZE.small,
              color: TEXT_SECONDARY,
              margin: 0,
              marginBottom: 24,
              lineHeight: 1.5,
            }}
          >
            Entiende tu juego, mejora con cada ronda.
          </p>

          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {PRO_FEATURES.map((f) => (
              <li
                key={f}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  fontSize: FONT_SIZE.small,
                  fontWeight: 400,
                  color: TEXT_SECONDARY,
                  paddingTop: 8,
                  paddingBottom: 8,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: GOLD,
                    flexShrink: 0,
                  }}
                />
                {f}
              </li>
            ))}
          </ul>

          {plan === 'pago' ? <PlanActual /> : (
            <div style={{ visibility: plan === 'cargando' ? 'hidden' : 'visible' }}>
              <Button
                variant="commit"
                size="lg"
                fullWidth
                className="mt-6"
                onClick={() => addToast({ type: 'info', title: 'Próximamente', message: 'Estamos preparando el sistema de pagos. Te avisaremos cuando esté listo.' })}
              >
                Probar 14 días gratis
              </Button>
              <p
                style={{
                  fontSize: FONT_SIZE.caption,
                  color: TEXT_SECONDARY,
                  textAlign: 'center',
                  margin: 0,
                  marginTop: 12,
                }}
              >
                Sin tarjeta · cancelas cuando quieras
              </p>
            </div>
          )}
        </section>

        {/* ── Founding Member ── */}
        <section
          style={{
            textAlign: 'center',
            marginBottom: 32,
            padding: '32px 0',
            borderTop: '1px solid var(--surface-border)',
            borderBottom: '1px solid var(--surface-border)',
          }}
        >
          <p
            className="num"
            style={{
              fontSize: FONT_SIZE.statHero,
              fontWeight: 700,
              color: TEXT_PRIMARY,
              margin: 0,
              lineHeight: 1,
            }}
          >
            73
          </p>
          <p
            style={{
              fontSize: FONT_SIZE.small,
              color: TEXT_SECONDARY,
              margin: 0,
              marginTop: 8,
              letterSpacing: '0.02em',
            }}
          >
            cupos de 100
          </p>
          <p
            style={{
              fontSize: FONT_SIZE.small,
              color: TEXT_SECONDARY,
              margin: 0,
              marginTop: 16,
              lineHeight: 1.6,
              maxWidth: 280,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            Founding Members pagan este precio de por vida.
            <br />
            Después sube.
          </p>
        </section>

        {/* ── Trust ── */}
        <section style={{ textAlign: 'center', paddingBottom: 24 }}>
          {[
            'Sin tarjeta de crédito para probar.',
            'Cancelas cuando quieras.',
            'Tus datos son tuyos, siempre.',
          ].map((line) => (
            <p
              key={line}
              style={{
                fontSize: FONT_SIZE.caption,
                color: TEXT_TERTIARY,
                margin: 0,
                lineHeight: 2.2,
              }}
            >
              {line}
            </p>
          ))}
        </section>
      </div>
    </div>
  )
}
