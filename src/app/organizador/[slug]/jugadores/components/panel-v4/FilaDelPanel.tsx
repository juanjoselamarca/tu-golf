'use client'

import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { Check, ChevronRight, Plus } from '@/components/icons'
import type { EstadoDeFila } from '@/lib/data/tournaments/para-jugar'

/** Qué pasa al tocar la fila: ir a otra pantalla, abrir/cerrar lo suyo debajo, o nada (solo informa, sin flecha). */
export type AccionDeLaFila =
  | { tipo: 'ir'; href: string }
  | { tipo: 'tocar'; onTocar: () => void; expandida?: boolean; controla?: string }
  | { tipo: 'info' }

interface Props {
  titulo: string
  /** La línea de detalle (texto, o texto con cuadrados de equipo y la píldora «sugerido»). */
  detalle: ReactNode
  /** El círculo de 28 px; sin él (filas de «Si lo necesitas») la fila empieza en el título. */
  estado?: EstadoDeFila | null
  /** En `por_confirmar`: el número del círculo dorado. */
  pendientes?: number | null
  accion: AccionDeLaFila
  /** Flecha (va a otra pantalla) o + (agrega). */
  fin?: 'flecha' | 'mas'
  testId?: string
}

/** Lo que dice cada marca a un lector de pantalla (el círculo es solo forma). */
const ESTADO_LEIDO: Record<EstadoDeFila, string> = {
  listo: 'Listo',
  falta: 'Falta',
  por_confirmar: 'Por confirmar',
  todavia_no: 'Todavía no',
}

/**
 * La fila del panel v4 (diseño 17-dic, regla 3): 64 px, estado de 28 px, título, una línea de detalle y la flecha.
 * Todas iguales. La que falta o espera confirmación va destacada (fondo crema de borde a borde); la que falta, con el
 * detalle en rojo.
 */
export function FilaDelPanel({ titulo, detalle, estado = null, pendientes = null, accion, fin = 'flecha', testId }: Props) {
  const destacada = estado === 'falta' || estado === 'por_confirmar'
  const estilo: CSSProperties = {
    ...FILA,
    gridTemplateColumns: estado ? '28px minmax(0, 1fr) 20px' : 'minmax(0, 1fr) 20px',
    ...(destacada ? DESTACADA : null),
  }
  const contenido = (
    <>
      {estado && <MarcaDeEstado estado={estado} pendientes={pendientes} />}
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 500, color: 'var(--text)' }}>
          {estado && <span className="sr-only">{ESTADO_LEIDO[estado]}: </span>}
          {titulo}
        </span>
        <span style={{ ...DETALLE, ...(estado === 'falta' ? { color: 'var(--error-fg)', fontWeight: 600 } : null) }}>
          {/* Una línea siempre: un nombre largo («Falta el tee de Juan Ignacio Fernández Concha») se corta con «…»; el
              nombre completo lo dice Revisar. */}
          {typeof detalle === 'string' ? <TextoEnUnaLinea texto={detalle} /> : detalle}
        </span>
      </span>
      <span aria-hidden="true" style={{ color: 'var(--text-3)', display: 'grid', placeItems: 'center' }}>
        {accion.tipo === 'info' ? null : fin === 'mas' ? <Plus style={{ width: 20, height: 20 }} strokeWidth={1.75} /> : (
          <ChevronRight
            style={{ width: 20, height: 20, transition: 'transform 150ms', transform: accion.tipo === 'tocar' && accion.expandida ? 'rotate(90deg)' : undefined }}
            strokeWidth={1.75}
          />
        )}
      </span>
    </>
  )
  if (accion.tipo === 'info') return <div data-testid={testId} data-estado={estado ?? undefined} style={estilo}>{contenido}</div>
  if (accion.tipo === 'ir') {
    return <Link href={accion.href} data-testid={testId} data-estado={estado ?? undefined} style={estilo}>{contenido}</Link>
  }
  return (
    <button
      type="button"
      onClick={accion.onTocar}
      aria-expanded={accion.expandida}
      aria-controls={accion.controla}
      data-testid={testId}
      data-estado={estado ?? undefined}
      // Sin el atajo `border`: en el objeto iría después de `borderBottom` (la clave conserva su lugar) y la borraría.
      style={{ ...estilo, width: destacada ? 'calc(100% + 32px)' : '100%', textAlign: 'left', font: 'inherit', background: destacada ? DESTACADA.background : 'transparent', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
    >
      {contenido}
    </button>
  )
}

/** ✓ negro listo · «!» rojo falta · número dorado por confirmar · círculo punteado todavía no. */
export function MarcaDeEstado({ estado, pendientes }: { estado: EstadoDeFila; pendientes: number | null }) {
  const base: CSSProperties = { width: 28, height: 28, borderRadius: '50%', display: 'grid', placeItems: 'center', boxSizing: 'border-box', fontSize: 13, fontWeight: 700 }
  if (estado === 'listo') {
    return <span aria-hidden="true" style={{ ...base, background: 'var(--text)', color: 'var(--bg)' }}><Check style={{ width: 16, height: 16 }} strokeWidth={2.5} /></span>
  }
  if (estado === 'falta') return <span aria-hidden="true" style={{ ...base, background: 'var(--error-bg)', color: 'var(--error-fg)' }}>!</span>
  if (estado === 'por_confirmar') {
    return <span aria-hidden="true" style={{ ...base, border: '2px solid var(--brand-on-bg)', color: 'var(--brand-on-bg)' }}>{pendientes ?? ''}</span>
  }
  return <span aria-hidden="true" style={{ ...base, border: '2px dashed var(--panel-marca-pendiente)' }} />
}

/** La píldora gris «sugerido»: lo propuso la app y el organizador no lo ha tocado (regla 4). */
export function PildoraSugerido() {
  return (
    <span style={{ flex: 'none', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', border: '1px solid var(--border-md)', borderRadius: 6, padding: '0 6px', lineHeight: '18px' }}>
      sugerido
    </span>
  )
}

const FILA: CSSProperties = {
  display: 'grid',
  columnGap: 12,
  alignItems: 'center',
  minHeight: 64,
  padding: '8px 0',
  boxSizing: 'border-box',
  borderBottom: '1px solid var(--border)',
  textDecoration: 'none',
  color: 'var(--text)',
}

const DESTACADA: CSSProperties = {
  background: 'var(--panel-fila-destacada)',
  margin: '0 -16px',
  padding: '8px 16px',
  borderBottom: 'none',
}

const UNA_LINEA: CSSProperties = { minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }

/**
 * El texto de un detalle, siempre en una línea (filas de 64 px): lo largo se corta con «…» y queda entero en `title`.
 * El texto completo de lo que bloquea lo muestra «Revisar e iniciar».
 */
export function TextoEnUnaLinea({ texto }: { texto: string }) {
  return <span style={UNA_LINEA} title={texto}>{texto}</span>
}

const DETALLE: CSSProperties = {
  marginTop: 2,
  fontSize: 14,
  color: 'var(--text-2)',
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  // Sin wrap: la píldora «sugerido» no salta a otra línea; el texto se achica con «…» (`TextoEnUnaLinea`).
  flexWrap: 'nowrap',
  minWidth: 0,
}
