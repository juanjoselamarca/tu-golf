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

import { PestanasSubrayadas, type PestanaSubrayada } from '@/components/ui/PestanasSubrayadas'
import { PASOS, pasoPorClave, type ClaveDePaso } from './pasos'
import { FONT_SIZE } from '@/lib/font-size'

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

const tituloStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.body, color: 'var(--text-2)' }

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
  // Las pestañas del sistema (DESIGN §14.5): el punto de error va en `--error-fg` y se dice en el nombre accesible.
  const pestanas: PestanaSubrayada<ClaveDePaso>[] = PASOS.map((p) => ({
    clave: p.clave,
    titulo: p.titulo,
    idPestana: idDePestana(p.clave),
    idPanel: idDelPanel(p.clave),
    testId: `paso-${p.clave}`,
    ...(pasosConError.includes(p.clave)
      ? { punto: { color: 'var(--error-fg)', nombreAccesible: `${p.titulo}, con un error`, testId: `paso-${p.clave}-error` } }
      : {}),
  }))
  return <PestanasSubrayadas pestanas={pestanas} actual={actual} onIr={onIr} etiqueta={etiqueta} />
}
