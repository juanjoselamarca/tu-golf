'use client'

// Puntaje personalizado de la copa (decisión 01-dic-2026), junto a los grupos/matches del panel. Solo en torneos que se
// juegan como copa (match play por grupos). Lógica en `useValorEnCopa`; acá solo la vista.

import { Toggle } from '@/components/ui/Toggle'
import { ConfirmModal } from '@/components/ConfirmModal'
import { VALORES_DE_MATCH } from '@/golf/formats/copa-match-play'
import { textoDePuntosDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/copa-texto'
import { MENSAJE_VALOR_EN_COPA } from '@/lib/data/tournaments/valor-en-copa'
import { useValorEnCopa, type ValorEnCopa } from '../hooks/useValorEnCopa'

/** Copy de la sección. */
export const COPY_PUNTAJE = {
  titulo: 'Puntaje personalizado',
  bloqueo: 'Se bloquea al empezar el primer match',
  noDisponible: 'El puntaje personalizado todavía no está disponible.',
  reintentar: 'Reintentar',
  reintentando: 'Reintentando…',
  capitanes: 'Capitanes',
  /** Qué se elige acá (Juanjo 07-dic: no se sabía si el valor era por salida ni qué hacía «Capitanes»). */
  ayuda: 'Cuánto vale cada match en la copa. «Capitanes» solo lo marca así en el tablero; no cambia los puntos.',
  vale: 'vale',
} as const

function Candado() {
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}

const TARJETA = {
  background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '16px',
  boxShadow: 'var(--shadow-card)', padding: '20px', marginBottom: '32px',
} as const
const TITULO = { fontFamily: '"Playfair Display", serif', fontSize: '18px', color: 'var(--text)', margin: 0 } as const

/** `clave`: cambia al crear o borrar grupos (se releen los matches). */
export function PuntajeDeLaCopaSection({ slug, clave }: { slug: string; clave: string }) {
  return <PuntajeDeLaCopaVista copa={useValorEnCopa(slug, clave)} />
}

function BotonReintentar({ copa }: { copa: ValorEnCopa }) {
  return (
    <button
      type="button"
      onClick={copa.reintentar}
      disabled={copa.leyendo}
      aria-busy={copa.leyendo}
      style={{
        minHeight: '44px', padding: '0 18px', borderRadius: '999px', fontSize: '14px', fontWeight: 600,
        cursor: copa.leyendo ? 'progress' : 'pointer', opacity: copa.leyendo ? 0.7 : 1,
        border: '1px solid var(--brand-on-bg)', background: 'transparent', color: 'var(--brand-on-bg)',
      }}
    >
      {copa.leyendo ? COPY_PUNTAJE.reintentando : COPY_PUNTAJE.reintentar}
    </button>
  )
}

export function PuntajeDeLaCopaVista({ copa }: { copa: ValorEnCopa }) {
  const { matches, disponible, bloqueado, encendido, guardando, error, cargando } = copa
  if (cargando) return null
  // No se pudo leer: la tarjeta queda con el error y «Reintentar» (no desaparece en silencio).
  if (matches.length === 0) {
    if (!error) return null
    return (
      <section aria-labelledby="puntaje-copa-titulo" style={TARJETA}>
        <h2 id="puntaje-copa-titulo" style={TITULO}>{COPY_PUNTAJE.titulo}</h2>
        <p role="alert" style={{ fontSize: '13px', color: 'var(--error-fg)', margin: '8px 0 12px' }}>{error}</p>
        <BotonReintentar copa={copa} />
      </section>
    )
  }
  const fijo = bloqueado || !disponible
  const controlesInactivos = fijo || guardando

  return (
    <section aria-labelledby="puntaje-copa-titulo" style={TARJETA}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div style={{ minWidth: 0 }}>
          <h2 id="puntaje-copa-titulo" style={TITULO}>
            {COPY_PUNTAJE.titulo}
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-2)', margin: '4px 0 0', fontVariantNumeric: 'tabular-nums' }}>
            {textoDePuntosDeLaCopa(copa.puntosEnJuego, { conPalabraPuntos: true })}
          </p>
        </div>
        <Toggle checked={encendido} onChange={copa.alternar} disabled={controlesInactivos} ariaLabel={COPY_PUNTAJE.titulo} />
      </div>

      {encendido && (
        <p style={{ fontSize: '13px', color: 'var(--text-2)', margin: '12px 0 0' }}>{COPY_PUNTAJE.ayuda}</p>
      )}
      {encendido && (
        <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gap: '8px' }}>
          {matches.map((m) => (
            <li
              key={m.id}
              style={{
                display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px 12px',
                padding: '10px 12px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '12px',
              }}
            >
              <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text)', minWidth: 0, overflowWrap: 'anywhere' }}>{m.nombre}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div role="group" aria-label={`Puntos de ${m.nombre}`} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span aria-hidden style={{ fontSize: '13px', color: 'var(--text-2)', marginRight: '2px' }}>{COPY_PUNTAJE.vale}</span>
                  {VALORES_DE_MATCH.map((v) => {
                    const activo = m.valor === v
                    return (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={activo}
                        aria-label={`${m.nombre} vale ${v} ${v === 1 ? 'punto' : 'puntos'}`}
                        disabled={controlesInactivos}
                        onClick={() => copa.cambiarValor(m.id, v)}
                        style={{
                          minWidth: '44px', minHeight: '44px', borderRadius: '10px', fontSize: '15px', fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                          border: `1px solid ${activo ? 'var(--brand-on-bg)' : 'var(--border-md)'}`,
                          background: activo ? 'var(--brand-on-bg)' : 'transparent',
                          color: activo ? 'var(--bg-card-light)' : 'var(--text)',
                          cursor: controlesInactivos ? 'not-allowed' : 'pointer',
                          opacity: fijo && !activo ? 0.5 : 1,
                        }}
                      >
                        {v}
                      </button>
                    )
                  })}
                </div>
                <button
                  type="button"
                  aria-pressed={m.capitanes}
                  aria-label={`${m.nombre}: match de ${COPY_PUNTAJE.capitanes.toLowerCase()}`}
                  disabled={controlesInactivos}
                  onClick={() => copa.alternarCapitanes(m.id)}
                  style={{
                    minHeight: '44px', padding: '0 14px', borderRadius: '999px', fontSize: '13px', fontWeight: 600,
                    border: `1px solid ${m.capitanes ? 'var(--brand-on-bg)' : 'var(--border-md)'}`,
                    background: m.capitanes ? 'var(--brand-on-bg)' : 'transparent',
                    color: m.capitanes ? 'var(--bg-card-light)' : 'var(--text-2)',
                    cursor: controlesInactivos ? 'not-allowed' : 'pointer',
                    opacity: fijo && !m.capitanes ? 0.5 : 1,
                  }}
                >
                  {COPY_PUNTAJE.capitanes}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {disponible ? (
        <p style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--text-2)', margin: '12px 0 0' }}>
          {bloqueado && <Candado />}
          {/* Bloqueada: en pasado y con el mismo texto que el rechazo del servidor (una fuente). */}
          {bloqueado ? MENSAJE_VALOR_EN_COPA.bloqueado : COPY_PUNTAJE.bloqueo}
        </p>
      ) : (
        <p style={{ fontSize: '13px', color: 'var(--text-2)', margin: '12px 0 0' }}>{COPY_PUNTAJE.noDisponible}</p>
      )}
      {error && (
        <p role="alert" style={{ fontSize: '13px', color: 'var(--error-fg)', margin: '8px 0 0' }}>{error}</p>
      )}
      {/* Falló una relectura con matches en pantalla (p. ej. tras guardar con mala señal): el error no queda sin salida. */}
      {copa.errorDeLectura && <div style={{ marginTop: '8px' }}><BotonReintentar copa={copa} /></div>}

      <ConfirmModal {...copa.confirmModalProps} />
    </section>
  )
}
