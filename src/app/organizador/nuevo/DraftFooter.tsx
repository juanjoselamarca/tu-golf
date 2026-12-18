'use client'

// src/app/organizador/nuevo/DraftFooter.tsx
//
// Pie fijo de cada paso de «Nuevo torneo» (diseño v4, pantallas 1 a 3). Arriba, la línea «Falta: …» de ESTE paso
// (lo-que-falta.ts) que lleva al campo al tocarla; en el último paso, si lo que falta está en otro, lo nombra y lleva a
// ese paso. Abajo el botón de oro: «Siguiente» o «Crear torneo» (`botonPrincipal`), y un enlace secundario: «Copiar un
// torneo anterior» en el paso 1 y «Vista previa» en el 3. La línea y el botón leen la misma lista de bloqueos
// (`useBloqueosDelBorrador`).

import { useMemo, useState } from 'react'
import type { ValidationError } from '@/golf/tournament-config-validator'
import { idDelCampo, loQueFalta, textoDeLoQueFalta } from './lo-que-falta'
import { focusFirstInvalidField } from './components/DraftSyncStatus'
import { bloqueosPorPaso, botonPrincipal, pasoPorClave, primerPasoConFalta, type ClaveDePaso } from './pasos/pasos'

export interface DraftFooterProps {
  paso: ClaveDePaso
  bloqueos: readonly ValidationError[]
  listo: boolean
  onSiguiente: () => void
  /** Lleva a otro paso y, si se pasa, al campo que falta ahí. */
  onIrAPaso: (paso: ClaveDePaso, campo: string | null) => void
  onCreate: () => Promise<void>
  onPreview: () => void
  /** Paso 1: «Copiar un torneo anterior» (abre las otras formas de empezar). Sin él no se ofrece. */
  copiar?: { texto: string; onCopiar: () => void } | null
}

export function DraftFooter({ paso, bloqueos, listo, onSiguiente, onIrAPaso, onCreate, onPreview, copiar }: DraftFooterProps) {
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const porPaso = useMemo(() => bloqueosPorPaso(bloqueos), [bloqueos])
  const accion = botonPrincipal(paso, listo)
  // Lo que falta en este paso; en el último, también lo de otro paso (si no, el botón gris no diría por qué).
  const otroPaso = paso === 'como' && porPaso[paso].length === 0 ? primerPasoConFalta(porPaso) : null
  const falta = useMemo(() => loQueFalta(otroPaso ? porPaso[otroPaso] : porPaso[paso]), [porPaso, paso, otroPaso])
  const hayFalta = !listo && (porPaso[paso].length > 0 || !!otroPaso)

  const handleCreate = async () => {
    if (!listo || submitting) return
    setSubmitting(true)
    setErrorMsg(null)
    try {
      await onCreate()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error creando el torneo')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={containerStyle}>
      {errorMsg && (
        <div style={errorStyle} role="alert">
          {errorMsg}
        </div>
      )}

      {hayFalta && (
        <button
          type="button"
          style={faltaStyle}
          onClick={() => (otroPaso ? onIrAPaso(otroPaso, falta.primerCampo) : irAlCampo(falta.primerCampo))}
          aria-live="polite"
        >
          <b style={faltaTituloStyle}>{otroPaso ? `Falta en ${pasoPorClave(otroPaso).titulo}:` : 'Falta:'}</b>{' '}
          {textoDeLoQueFalta(falta)}
        </button>
      )}

      {accion === 'siguiente' ? (
        <button type="button" style={principalStyle(true, false)} onClick={onSiguiente}>
          Siguiente
        </button>
      ) : (
        <button type="button" style={principalStyle(listo, submitting)} disabled={!listo || submitting} onClick={handleCreate}>
          {submitting ? 'Creando…' : 'Crear torneo'}
        </button>
      )}

      {paso === 'basico' && copiar && (
        <button type="button" style={secundarioStyle} onClick={copiar.onCopiar} data-testid="nuevo-otras-formas">
          {copiar.texto}
        </button>
      )}
      {paso === 'como' && (
        <button type="button" style={secundarioStyle} onClick={onPreview}>
          Vista previa
        </button>
      )}
    </div>
  )
}

/** Lleva al campo donde se corrige el primer bloqueo; sin un campo conocido, al primero marcado con error. */
export function irAlCampo(campo: string | null): void {
  const id = idDelCampo(campo)
  const caja = id ? document.getElementById(id) : null
  const destino = caja?.matches('input, select, textarea, button')
    ? caja
    : caja?.querySelector<HTMLElement>('input, select, textarea, button')
  if (!destino) {
    focusFirstInvalidField()
    return
  }
  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  destino.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'center' })
  destino.focus({ preventScroll: true })
}

const containerStyle: React.CSSProperties = {
  position: 'sticky',
  bottom: 'var(--bottom-nav-height)',
  left: 0,
  right: 0,
  zIndex: 20,
  // Sin barra inferior (el Navbar la esconde en /organizador/*) el pie toca el borde: el safe-area lo saca de la zona
  // del gesto del iPhone. Con barra, su alto ya lo incluye y el max deja los 12 px de siempre.
  padding: '12px 16px max(12px, calc(12px + env(safe-area-inset-bottom, 0px) - var(--bottom-nav-height)))',
  // Arriba, auto: en un paso corto el pie baja hasta el borde inferior en vez de quedar pegado al último campo.
  margin: 'auto -16px 0',
  borderTop: '1px solid var(--border-md)',
  background: 'var(--bg-surface)',
  fontFamily: '"DM Sans", sans-serif',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: 4,
}

// El botón de oro a todo el ancho (pantallas 1 a 3). Deshabilitado sin gris claro fijo (se veía blanco en oscuro):
// transparente, con el borde de los campos y el texto en --text-2 (4,5:1 en ambos temas).
const principalStyle = (activo: boolean, submitting: boolean): React.CSSProperties => ({
  appearance: 'none',
  width: '100%',
  minHeight: 52,
  padding: '0 20px',
  borderRadius: 12,
  border: activo ? '1px solid var(--brand-gold)' : '1px solid var(--campo, var(--border-md))',
  background: activo ? 'var(--brand-gold)' : 'transparent',
  color: activo ? '#0a1419' : 'var(--text-2)',
  fontFamily: 'inherit',
  fontWeight: 700,
  fontSize: 16,
  cursor: activo && !submitting ? 'pointer' : 'not-allowed',
  transition: 'background-color 150ms ease',
  opacity: submitting ? 0.7 : 1,
})

// Enlace de texto bajo el botón: camino secundario, no compite con el oro.
const secundarioStyle: React.CSSProperties = {
  appearance: 'none',
  alignSelf: 'center',
  minHeight: 44,
  padding: '0 12px',
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontFamily: 'inherit',
  fontWeight: 600,
  fontSize: 14,
  cursor: 'pointer',
}

// La línea «Falta: …»: una o dos líneas de 13 px en el mismo pie, sin caja. Es un botón: tocarla lleva al campo.
const faltaStyle: React.CSSProperties = {
  appearance: 'none',
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  width: '100%',
  minHeight: 44,
  padding: '6px 0',
  border: 'none',
  background: 'transparent',
  textAlign: 'left',
  fontFamily: 'inherit',
  fontSize: 13,
  lineHeight: 1.35,
  color: 'var(--text-2)',
  cursor: 'pointer',
}

const faltaTituloStyle: React.CSSProperties = {
  fontWeight: 600,
  color: 'var(--text)',
}

const errorStyle: React.CSSProperties = {
  background: 'var(--error-bg)',
  color: 'var(--error-fg)',
  padding: '8px 12px',
  borderRadius: 8,
  fontSize: 13,
  border: '1px solid var(--error-border)',
}
