'use client'

// src/app/organizador/nuevo/pasos/BarraDePasos.tsx
//
// «Paso N de 3 · <título>» y la barra de tres segmentos (diseño v4): dorado el actual, oscuros los que ya pasó y grises
// los que vienen. Cada segmento es un botón de 44 px de alto: se puede saltar a cualquier paso (ningún paso obliga a
// recorrer los otros; repetir un torneo o corregir lo que falta en otro paso no cuesta tres «Siguiente»).
//
// «Editar torneo» (modo `pestanas`, revisión Fable 11b): editar es acceso libre, no un recorrido. Los tres nombres van
// como pestañas tocables (tablist): la activa en oro con subrayado de 2 px, las otras en secundario, y un punto de error
// en la del paso que tiene uno. Crear no pasa el modo y queda idéntico.

import { PASOS, pasoPorClave, type ClaveDePaso } from './pasos'

export function BarraDePasos({ actual, onIr, etiqueta = 'Pasos para crear el torneo', modo = 'pasos', pasosConError = [] }: {
  actual: ClaveDePaso
  onIr: (paso: ClaveDePaso) => void
  /** «Editar torneo» usa los mismos pasos: la barra dice para qué son. */
  etiqueta?: string
  /** `pestanas`: los tres nombres tocables, sin «Paso N de 3» (editar). Por defecto, la barra de crear. */
  modo?: 'pasos' | 'pestanas'
  /** Solo con `pestanas`: los pasos con un error de validación llevan un punto. */
  pasosConError?: readonly ClaveDePaso[]
}) {
  if (modo === 'pestanas') return <Pestanas actual={actual} onIr={onIr} etiqueta={etiqueta} pasosConError={pasosConError} />
  const paso = pasoPorClave(actual)
  return (
    <nav aria-label={etiqueta} style={contenedorStyle}>
      <p style={tituloStyle}>
        Paso {paso.numero} de {PASOS.length} · <b style={negritaStyle}>{paso.titulo}</b>
      </p>
      <ol style={listaStyle}>
        {PASOS.map((p) => {
          const estado = p.numero === paso.numero ? 'actual' : p.numero < paso.numero ? 'hecho' : 'viene'
          return (
            <li key={p.clave} style={itemStyle}>
              <button
                type="button"
                style={botonStyle}
                onClick={() => onIr(p.clave)}
                aria-current={estado === 'actual' ? 'step' : undefined}
                aria-label={`Paso ${p.numero}: ${p.titulo}`}
                data-testid={`paso-${p.clave}`}
              >
                <span aria-hidden="true" style={{ ...segmentoStyle, background: COLOR[estado] }} />
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

// Hecho = texto principal (oscuro en claro, claro en oscuro); lo que viene, el borde de los campos.
const COLOR = { actual: 'var(--brand-gold)', hecho: 'var(--text)', viene: 'var(--border-md)' } as const

const contenedorStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column' }

const tituloStyle: React.CSSProperties = { margin: 0, fontSize: 15, color: 'var(--text-2)' }

const negritaStyle: React.CSSProperties = { fontWeight: 700, color: 'var(--text)' }

const listaStyle: React.CSSProperties = { display: 'flex', gap: 8, margin: 0, padding: 0, listStyle: 'none' }

const itemStyle: React.CSSProperties = { flex: 1, minWidth: 0 }

// El segmento se ve de 5 px; el botón que lo contiene mide 44 de alto (objetivo táctil).
const botonStyle: React.CSSProperties = {
  appearance: 'none',
  display: 'flex',
  alignItems: 'center',
  width: '100%',
  minHeight: 44,
  margin: '-12px 0 -16px',
  padding: 0,
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
}

const segmentoStyle: React.CSSProperties = { display: 'block', width: '100%', height: 5, borderRadius: 3 }

/** Las pestañas y sus paneles se nombran igual en la barra y en quien pinta el paso (`role="tabpanel"`). */
export const idDePestana = (paso: ClaveDePaso) => `pestana-${paso}`
export const idDelPanel = (paso: ClaveDePaso) => `panel-${paso}`

function Pestanas({ actual, onIr, etiqueta, pasosConError }: {
  actual: ClaveDePaso
  onIr: (paso: ClaveDePaso) => void
  etiqueta: string
  pasosConError: readonly ClaveDePaso[]
}) {
  // Flechas izquierda/derecha: la pestaña vecina, con activación automática (patrón de pestañas WAI-ARIA).
  const mover = (ev: React.KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    ev.preventDefault()
    const destino = PASOS[(i + d + PASOS.length) % PASOS.length].clave
    onIr(destino)
    ev.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-testid="paso-${destino}"]`)?.focus()
  }
  return (
    <div role="tablist" aria-label={etiqueta} style={pestanasStyle}>
      {PASOS.map((p, i) => {
        const activa = p.clave === actual
        const conError = pasosConError.includes(p.clave)
        return (
          <button
            key={p.clave}
            type="button"
            role="tab"
            id={idDePestana(p.clave)}
            aria-controls={idDelPanel(p.clave)}
            aria-selected={activa}
            tabIndex={activa ? 0 : -1}
            aria-label={conError ? `${p.titulo}, con un error` : undefined}
            data-testid={`paso-${p.clave}`}
            onClick={() => onIr(p.clave)}
            onKeyDown={(ev) => mover(ev, i)}
            style={{
              ...pestanaStyle,
              color: activa ? 'var(--brand-on-bg)' : 'var(--text-2)',
              fontWeight: activa ? 700 : 500,
              borderBottom: `2px solid ${activa ? 'var(--brand-on-bg)' : 'transparent'}`,
            }}
          >
            {p.titulo}
            {conError && <span aria-hidden="true" data-testid={`paso-${p.clave}-error`} style={puntoDeErrorStyle} />}
          </button>
        )
      })}
    </div>
  )
}

// Una línea fina bajo las tres pestañas; la activa la tapa con su subrayado de 2 px.
const pestanasStyle: React.CSSProperties = { display: 'flex', gap: 4, borderBottom: '1px solid var(--border)' }

// 14 px fijo (Secundario, DESIGN.md §4): la escala no tiene 15 px, y a 14 «Lo básico · Cancha · Cómo se juega» cabe
// entero en 320 (medido en la captura del e2e de punta a punta).
const pestanaStyle: React.CSSProperties = {
  appearance: 'none',
  flex: '1 1 auto',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  minHeight: 44,
  margin: '0 0 -1px',
  padding: '0 4px',
  border: 'none',
  background: 'transparent',
  fontSize: 14,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}

const puntoDeErrorStyle: React.CSSProperties = { width: 8, height: 8, borderRadius: '50%', background: 'var(--error-fg)', flexShrink: 0 }
