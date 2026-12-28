'use client'

import type { CSSProperties, ReactNode } from 'react'
import { Plus } from '@/components/icons'
import { IconoWhatsApp } from '@/components/icons/IconoWhatsApp'
import { TEXTO_ABRIR_INSCRIPCIONES } from '@/golf/torneo/entrada-del-evento'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * abierta: cada jugador se inscribe con el link (pantalla 4) · cerrada: ya no entra nadie (pantalla 8) · comite: la
 * lista la arma el comité (pantalla 10) · borrador: todavía no se abre (no está en los mockups: las mismas piezas).
 */
export type VarianteDeInscripcion = 'abierta' | 'cerrada' | 'comite' | 'borrador'

interface Props {
  variante: VarianteDeInscripcion
  aprobados: number
  /** El cupo del torneo; null = sin tope (sin barra, dice «inscritos»). */
  cupo: number | null
  /** El link de WhatsApp con la invitación (`wa.me`). */
  hrefInvitar: string
  onAgregar: () => void
  onPegarLista: () => void
  onAbrir: () => void
  abriendo: boolean
}

const TITULO: Record<VarianteDeInscripcion, string> = {
  abierta: 'Inscripción abierta',
  cerrada: 'Inscripción cerrada',
  comite: 'Lista del comité',
  borrador: 'Inscripción sin abrir',
}

/** La tarjeta de la inscripción del panel v4: cuántos van, la barra del cupo y las dos acciones que siguen. */
export function TarjetaDeInscripcion({ variante, aprobados, cupo, hrefInvitar, onAgregar, onPegarLista, onAbrir, abriendo }: Props) {
  const cuenta = (
    <span style={{ fontVariantNumeric: 'tabular-nums lining-nums', color: 'var(--text)' }}>
      <b style={{ fontWeight: 700 }}>{aprobados}</b>{' '}
      <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{cupo != null ? `de ${cupo}` : aprobados === 1 ? 'inscrito' : 'inscritos'}</span>
    </span>
  )
  const titulo = <span style={{ fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)' }}>{TITULO[variante]}</span>

  if (variante === 'cerrada') {
    return (
      <section data-testid="tarjeta-inscripcion" data-variante={variante} style={{ ...TARJETA, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        {titulo}
        {cuenta}
      </section>
    )
  }

  // El nombre accesible dice qué se agrega (la etiqueta visible queda dentro: WCAG 2.5.3).
  const agregar = <Boton onClick={onAgregar} etiqueta="Agregar jugador"><Plus aria-hidden="true" style={{ width: 18, height: 18 }} strokeWidth={2} />Agregar</Boton>
  return (
    <section data-testid="tarjeta-inscripcion" data-variante={variante} style={TARJETA}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        {titulo}
        {cuenta}
      </div>
      {cupo != null && variante !== 'borrador' && (
        <div
          role="progressbar"
          aria-label="Cupo"
          aria-valuemin={0}
          aria-valuemax={cupo}
          aria-valuenow={Math.min(aprobados, cupo)}
          style={{ height: 6, borderRadius: 3, background: 'var(--panel-boton-apagado)', overflow: 'hidden', marginTop: 10 }}
        >
          <i style={{ display: 'block', height: '100%', width: `${Math.min(100, (aprobados / cupo) * 100)}%`, background: 'var(--brand)' }} />
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
        {variante === 'abierta' && (
          <>
            <a href={hrefInvitar} target="_blank" rel="noopener noreferrer" data-testid="panel-invitar" aria-label="Invitar por WhatsApp" style={{ ...BOTON, ...PRINCIPAL }}>
              <IconoWhatsApp />Invitar
            </a>
            {agregar}
          </>
        )}
        {variante === 'comite' && (
          <>
            {agregar}
            <Boton onClick={onPegarLista}>Pegar lista</Boton>
          </>
        )}
        {variante === 'borrador' && (
          <>
            <Boton onClick={onAbrir} disabled={abriendo} principal>{abriendo ? 'Abriendo...' : TEXTO_ABRIR_INSCRIPCIONES}</Boton>
            {agregar}
          </>
        )}
      </div>
    </section>
  )
}

function Boton({ onClick, children, disabled = false, principal = false, etiqueta }: { onClick: () => void; children: ReactNode; disabled?: boolean; principal?: boolean; etiqueta?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={etiqueta} style={{ ...BOTON, ...(principal ? PRINCIPAL : null), cursor: disabled ? 'not-allowed' : 'pointer' }}>
      {children}
    </button>
  )
}

const TARJETA: CSSProperties = {
  marginTop: 16,
  padding: '14px 16px',
  border: '1px solid var(--border-md)',
  borderRadius: 16,
  background: 'var(--bg-surface)',
}

const BOTON: CSSProperties = {
  height: 44,
  borderRadius: 12,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '0 14px',
  font: 'inherit',
  fontSize: FONT_SIZE.small,
  fontWeight: 600,
  border: '1px solid var(--border-md)',
  background: 'var(--bg-surface)',
  color: 'var(--text)',
  textDecoration: 'none',
}

// Texto oscuro fijo sobre el dorado (como el mockup y los botones dorados del panel): 7,6:1.
const PRINCIPAL: CSSProperties = { background: 'var(--brand)', border: 'none', color: '#1a1d24' }
