'use client'

// src/app/organizador/nuevo/pasos/BarraDePasos.tsx
//
// «Paso N de 3 · <título>» y la barra de tres segmentos (diseño v4): dorado el actual, oscuros los que ya pasó y grises
// los que vienen. Cada segmento es un botón de 44 px de alto: se puede saltar a cualquier paso (ningún paso obliga a
// recorrer los otros; repetir un torneo o corregir lo que falta en otro paso no cuesta tres «Siguiente»).

import { PASOS, pasoPorClave, type ClaveDePaso } from './pasos'

export function BarraDePasos({ actual, onIr, etiqueta = 'Pasos para crear el torneo' }: {
  actual: ClaveDePaso
  onIr: (paso: ClaveDePaso) => void
  /** «Editar torneo» usa los mismos pasos: la barra dice para qué son. */
  etiqueta?: string
}) {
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
