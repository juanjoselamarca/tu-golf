'use client'

import { useId } from 'react'
import { HojaDelScorer, estiloBotonDeHoja } from '@/components/ronda/HojaDelScorer'
import type { HandicapDeEquipo } from '../hooks/useHandicapDeEquipo'

/** Título de la hoja: lo pidió un cierre («Falta…») o el anotador tocó el chip. */
export function tituloHojaDeHandicap(nombre: string, motivo: HandicapDeEquipo['motivo']): string {
  return motivo === 'falta' ? `Falta el hándicap de ${nombre}` : `Hándicap de ${nombre}`
}

/** Bajo el título: para qué se pide. */
export function detalleHojaDeHandicap(motivo: HandicapDeEquipo['motivo'], maximo: number): string {
  return motivo === 'falta' ? 'Escríbelo para cerrar la tarjeta.' : `El que les dio el club, de 0 a ${maximo}.`
}

/**
 * Hoja para escribir el hándicap del club de un equipo en plena ronda (`useHandicapDeEquipo`). Teclado numérico,
 * campo y botones grandes (en cancha, con guante y al sol), una mano: todo abajo, al alcance del pulgar.
 */
export function HandicapDeEquipoSheet({ h }: { h: HandicapDeEquipo }) {
  const campoId = useId()
  const avisoId = useId()
  if (!h.equipo) return null
  const { nombre } = h.equipo
  return (
    <HojaDelScorer
      titulo={tituloHojaDeHandicap(nombre, h.motivo)}
      detalle={detalleHojaDeHandicap(h.motivo, h.maximo)}
      onCerrar={h.cerrar}
      fondoTestId="handicap-equipo-fondo"
    >
      <form
        onSubmit={(e) => { e.preventDefault(); void h.guardar() }}
        style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
      >
        <input
          id={campoId}
          aria-label={`Hándicap de ${nombre}`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          autoFocus
          value={h.texto}
          placeholder={`0–${h.maximo}`}
          onChange={(e) => h.setTexto(e.target.value)}
          aria-invalid={h.error ? true : undefined}
          aria-describedby={h.error ? avisoId : undefined}
          disabled={h.guardando}
          className="num"
          style={{
            alignSelf: 'center', width: '128px', height: '64px', borderRadius: '12px',
            border: `2px solid ${h.error ? 'var(--error-fg)' : 'var(--border)'}`,
            background: 'var(--bg)', color: 'var(--text)', fontSize: '28px', fontWeight: 700, textAlign: 'center',
          }}
        />
        <div
          id={avisoId}
          role={h.error ? 'alert' : undefined}
          style={{ minHeight: '20px', fontSize: '14px', textAlign: 'center', color: 'var(--error-fg)', lineHeight: 1.4 }}
        >
          {h.error ?? ''}
        </div>
        <button
          type="submit"
          disabled={!h.listo || h.guardando}
          style={{ ...estiloBotonDeHoja(true), opacity: !h.listo || h.guardando ? 0.5 : 1 }}
        >
          {h.guardando ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" onClick={h.cerrar} disabled={h.guardando} style={estiloBotonDeHoja(false)}>
          Cancelar
        </button>
      </form>
    </HojaDelScorer>
  )
}
