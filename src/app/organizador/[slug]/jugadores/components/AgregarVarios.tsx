'use client'

import { type ReactNode, useState } from 'react'
import { inputStyle } from '../styles'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import type { LoteDelAlta } from '../hooks/useLoteDelAlta'
import { leerListaPegada, type LineaDeLaLista } from '../hooks/listaPegada'

/** Bajo la lista pegada: de dónde sale el tee de cada uno (C22, 07-dic: el lote no lo pide). */
export const TEXTO_TEE_DEL_LOTE = 'Todos quedan con el tee por defecto; si alguno sale de otro, cámbialo después en su fila.'

interface Props {
  lote: LoteDelAlta
  /** Inscribe la lista y devuelve cuántos entraron (0 = no entró ninguno y ya se avisó: la lista queda escrita). */
  onInscribirBatch?: (entries: LineaDeLaLista[]) => Promise<number>
  /** `tournaments.hcp_calc_mode`: decide si el número se rotula Índice o HCP. */
  hcpCalcMode?: string | null
  /** El equipo (o categoría) del lote: va primero, abajo de la lista se olvidaba (C22, 07-dic). */
  campoEquipo?: ReactNode
}

/**
 * «Varios»: pegar una lista de nombres (con su índice si lo traen) e inscribirlos como invitados.
 * Un solo toque agrega: la lista que se ve debajo ES la revisión. Antes había que tocar «Confirmar y agregar» y
 * después «Agregar N invitados» (LB-18: dos confirmaciones para lo mismo).
 */
export function AgregarVarios({ lote, onInscribirBatch, hcpCalcMode, campoEquipo = null }: Props) {
  const { texto, setTexto, resultado, setResultado } = lote
  const [agregando, setAgregando] = useState(false)
  const presentacion = presentacionHandicapInscrito(hcpCalcMode)
  const { lineas, repetidos } = leerListaPegada(texto)
  const n = lineas.length
  const plural = n !== 1

  const agregar = async () => {
    if (!onInscribirBatch || n === 0 || agregando) return
    setAgregando(true)
    try {
      const agregados = await onInscribirBatch(lineas)
      if (agregados === 0) return
      setResultado({ added: agregados, total: n })
      setTexto('')
    } finally {
      setAgregando(false)
    }
  }

  return (
    <div>
      {campoEquipo}
      <label htmlFor="alta-lista" style={{ display: 'block', fontSize: 15, color: 'var(--text-2)', fontWeight: 500, margin: '16px 0 4px' }}>
        Pega una lista, un jugador por línea
      </label>
      <p id="alta-lista-formato" style={{ fontSize: 13, color: 'var(--text-2)', margin: '0 0 8px' }}>
        Nombre, o nombre y {presentacion.enFrase} (ej: Juan Pérez, 18.4)
      </p>
      <textarea
        id="alta-lista"
        aria-describedby="alta-lista-formato"
        value={texto}
        onChange={(e) => { setTexto(e.target.value); setResultado(null) }}
        placeholder={'Juan Perez, 18.4\nMaria Lopez, 12.0\nPedro Gonzalez'}
        rows={6}
        style={{ ...inputStyle, width: '100%', resize: 'vertical', minHeight: 120, fontSize: 16 }}
      />
      <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '6px 0 0' }}>{TEXTO_TEE_DEL_LOTE}</p>

      {n > 0 && (
        <ul aria-label="Se agregan" style={{
          listStyle: 'none', margin: '12px 0 0', padding: '4px 12px', maxHeight: 180, overflowY: 'auto',
          background: 'var(--surface-soft)', border: '1px solid var(--border)', borderRadius: 8,
        }}>
          {lineas.map((l, i) => (
            <li key={i} style={{ fontSize: 14, color: 'var(--text)', padding: '6px 0', borderBottom: i < n - 1 ? '1px solid var(--border)' : 'none' }}>
              {l.name}
              <span style={{ color: 'var(--text-2)', marginLeft: 8, fontStyle: l.hcp == null ? 'italic' : undefined }}>
                {l.hcp != null ? `${presentacion.rotulo} ${presentacion.formatear(l.hcp)}` : `sin ${presentacion.enFrase}`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {repetidos.length > 0 && (
        <p role="note" style={{
          margin: '12px 0 0', padding: '10px 14px', borderRadius: 8, fontSize: 14,
          background: 'var(--status-warn-bg)', border: '1px solid var(--status-warn-border)', color: 'var(--status-warn-fg)',
        }}>
          Repetido{repetidos.length !== 1 ? 's' : ''} en la lista: {repetidos.join(', ')}
        </p>
      )}

      {n === 0 && texto.trim() !== '' && (
        <p role="alert" style={{ margin: '8px 0 0', fontSize: 14, color: 'var(--error-fg)' }}>
          No encontramos nombres. Escribe uno por línea.
        </p>
      )}

      {n > 0 && (
        <button
          type="button"
          onClick={agregar}
          disabled={agregando}
          style={{
            width: '100%', minHeight: 52, marginTop: 16, borderRadius: 12, border: 'none', fontSize: 17, fontWeight: 700,
            background: 'var(--brand)', color: '#070d18', cursor: agregando ? 'not-allowed' : 'pointer', opacity: agregando ? 0.6 : 1,
          }}
        >
          {agregando ? 'Agregando…' : `Agregar ${n} jugador${plural ? 'es' : ''}`}
        </button>
      )}

      {resultado && (
        <p role="status" style={{
          margin: '12px 0 0', padding: '10px 14px', borderRadius: 8, fontSize: 14, fontWeight: 600,
          background: 'var(--status-live-bg)', color: 'var(--status-live-fg)',
        }}>
          {resultado.added === resultado.total
            ? `${resultado.added} agregado${resultado.added !== 1 ? 's' : ''}`
            : `${resultado.added} de ${resultado.total} agregados`}
        </p>
      )}
    </div>
  )
}
