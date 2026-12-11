'use client'

import type { ReactNode } from 'react'
import { inputStyle } from '../styles'
import { useTapGuard } from '@/hooks/useTapGuard'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import type { LoteDelAlta } from '../hooks/useLoteDelAlta'
import { escribirLinea, hcpFueraDeRango, leerListaPegada, type LineaDeLaLista, type ResultadoDeInscribir } from '../hooks/listaPegada'

/** Bajo la lista pegada: de dónde sale el tee de cada uno (C22, 07-dic: el lote no lo pide). */
export const TEXTO_TEE_DEL_LOTE = 'Todos quedan con el tee por defecto; si alguno sale de otro, cámbialo después en su fila.'

interface Props {
  lote: LoteDelAlta
  /** Inscribe la lista: cuántos entraron y las líneas que no (0 agregados = ya se avisó y la lista queda escrita). */
  onInscribirBatch?: (entries: LineaDeLaLista[]) => Promise<ResultadoDeInscribir>
  /** `tournaments.hcp_calc_mode`: decide si el número se rotula Índice o HCP. */
  hcpCalcMode?: string | null
  /** El equipo (o categoría) del lote: va primero, abajo de la lista se olvidaba (C22, 07-dic). */
  campoEquipo?: ReactNode
}

/**
 * «Varios»: pegar una lista de nombres (con su índice si lo traen) e inscribirlos como invitados.
 * Un solo toque agrega: la lista que se ve debajo ES la revisión. Antes había que tocar «Confirmar y agregar» y
 * después «Agregar N invitados» (LB-18: dos confirmaciones para lo mismo). Por eso la lista avisa antes de enviar
 * todo lo que el servidor rechazaría o lo que se descarta (índice fuera de rango, "Pérez, Juan"), y las líneas que no
 * entran quedan escritas con su motivo.
 */
export function AgregarVarios({ lote, onInscribirBatch, hcpCalcMode, campoEquipo = null }: Props) {
  const { texto, setTexto, resultado, setResultado, agregando, setAgregando } = lote
  const presentacion = presentacionHandicapInscrito(hcpCalcMode)
  const { lineas, repetidos, descartes } = leerListaPegada(texto)
  const n = lineas.length
  const plural = n !== 1
  const fueraDeRango = lineas.filter(hcpFueraDeRango)
  const bloqueado = agregando || fueraDeRango.length > 0
  // `agregando` is state: a second tap before it renders would send the list again.
  const tapGuard = useTapGuard()

  const agregar = async () => {
    if (!onInscribirBatch || n === 0 || bloqueado) return
    setAgregando(true)
    try {
      const { agregados, fallidas } = await onInscribirBatch(lineas)
      // Ninguno entró (ya avisó el toast): la lista sigue escrita y no queda a la vista el resultado de un lote anterior.
      if (agregados === 0) { setResultado(null); return }
      setResultado({ added: agregados, total: n, fallidas })
      // Quedan escritos solo los que no entraron: re-enviar la lista entera duplicaba a los que sí.
      setTexto(fallidas.map(escribirLinea).join('\n'))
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
        readOnly={agregando}
        placeholder={'Juan Pérez, 18.4\nMaría López, 12.0\nPedro González'}
        rows={6}
        style={{ ...inputStyle, width: '100%', resize: 'vertical', minHeight: 120, fontSize: 16 }}
      />
      <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '6px 0 0' }}>{TEXTO_TEE_DEL_LOTE}</p>

      {n > 0 && (
        <ul aria-label="Se agregan" style={{
          listStyle: 'none', margin: '12px 0 0', padding: '4px 12px', maxHeight: 180, overflowY: 'auto',
          background: 'var(--surface-soft)', border: '1px solid var(--border)', borderRadius: 8,
        }}>
          {lineas.map((l, i) => {
            const malo = hcpFueraDeRango(l)
            return (
              <li key={i} style={{ fontSize: 14, color: 'var(--text)', padding: '6px 0', borderBottom: i < n - 1 ? '1px solid var(--border)' : 'none' }}>
                {l.name}
                <span style={{ color: malo ? 'var(--error-fg)' : 'var(--text-2)', fontWeight: malo ? 600 : undefined, marginLeft: 8, fontStyle: l.hcp == null ? 'italic' : undefined }}>
                  {l.hcp != null ? `${presentacion.rotulo} ${presentacion.formatear(l.hcp)}` : `sin ${presentacion.enFrase}`}
                  {malo && ' · fuera de rango'}
                </span>
              </li>
            )
          })}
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

      {descartes.length > 0 && (
        <p role="note" style={{
          margin: '12px 0 0', padding: '10px 14px', borderRadius: 8, fontSize: 14,
          background: 'var(--status-warn-bg)', border: '1px solid var(--status-warn-border)', color: 'var(--status-warn-fg)',
        }}>
          Solo se toma lo que va antes de la coma: {descartes.map(d => `«${d.name}» (sin «${d.descartado}»)`).join(', ')}.
          Si es apellido y nombre, escríbelo «Nombre Apellido».
        </p>
      )}

      {fueraDeRango.length > 0 && (
        <p role="alert" style={{ margin: '12px 0 0', fontSize: 14, color: 'var(--error-fg)' }}>
          Corrige {fueraDeRango.length === 1 ? 'el' : 'los'} {presentacion.enFrase} fuera de rango para agregar la lista.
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
          onClick={() => { void tapGuard(agregar) }}
          disabled={bloqueado}
          style={{
            width: '100%', minHeight: 52, marginTop: 16, borderRadius: 12, border: 'none', fontSize: 17, fontWeight: 700,
            background: 'var(--brand-on-bg)', color: 'var(--on-brand-on-bg)', cursor: bloqueado ? 'not-allowed' : 'pointer', opacity: fueraDeRango.length > 0 ? 0.6 : 1,
          }}
        >
          {agregando ? 'Agregando…' : `Agregar ${n} jugador${plural ? 'es' : ''}`}
        </button>
      )}

      {resultado && (
        <div role="status" style={{
          margin: '12px 0 0', padding: '10px 14px', borderRadius: 8, fontSize: 14,
          ...(resultado.fallidas.length === 0
            ? { background: 'var(--status-live-bg)', color: 'var(--status-live-fg)' }
            : { background: 'var(--status-warn-bg)', border: '1px solid var(--status-warn-border)', color: 'var(--status-warn-fg)' }),
        }}>
          <p style={{ margin: 0, fontWeight: 600 }}>
            {resultado.fallidas.length === 0
              ? `${resultado.added} agregado${resultado.added !== 1 ? 's' : ''}`
              : `${resultado.added} de ${resultado.total} agregados. No entraron (quedan escritos arriba):`}
          </p>
          {resultado.fallidas.length > 0 && (
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {resultado.fallidas.map((f, i) => <li key={i}>{f.name}: {f.motivo}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
