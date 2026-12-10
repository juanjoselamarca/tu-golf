'use client'

// «Unir a otro torneo en un evento» en el panel del torneo: rescata una unión que no alcanzó a hacerse al crear el
// torneo 2, o vuelve a unir dos torneos separados. El evento ya unido se maneja desde su panel (`AjustesDelEvento`).
// Lógica en hooks/useTorneoDosFormatos.ts; reglas en src/golf/torneo/dos-formatos.ts.

import { useId, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/ConfirmModal'
import { formatDate } from '@/lib/format'
import { NOMBRE_EVENTO_MAX, nombreDelEventoValido, nombreSugeridoDelEvento } from '@/golf/torneo/dos-formatos'
import type { TorneoVinculable } from '@/lib/data/torneos-dos-formatos'
import { rutaDeLaPortadaParaRevisar } from '@/golf/torneo/entrada-del-evento'
import { quitarUnionPendienteDeLaUrl, type UnionPendiente } from '@/lib/dos-formatos-cliente'
import { inputStyle } from '../styles'
import type { useTorneoDosFormatos } from '../hooks/useTorneoDosFormatos'

interface Props {
  /** Estado y acciones del vínculo: el panel llama al hook una vez y lo comparte con la tarjeta de invitación. */
  dos: ReturnType<typeof useTorneoDosFormatos>
  tournamentName: string
  /**
   * Torneo recién creado para un evento que no alcanzó a unirse (Nuevo torneo → «Evento de dos formatos»): la tarjeta
   * lo avisa y deja elegidos el otro torneo, el nombre y el orden (el otro arriba: se creó primero).
   */
  unionPendiente?: UnionPendiente | null
  /** Va dentro de un plegable que ya dice qué es: sin su propio título. */
  sinTitulo?: boolean
}

/** El título de la tarjeta y del plegable que la contiene. */
export const TITULO_UNIR_EN_EVENTO = 'Unir a otro torneo en un evento'

const tarjeta: CSSProperties = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--border-md)',
  borderRadius: '16px',
  padding: '16px',
  marginBottom: '24px',
}
const titulo: CSSProperties = { margin: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text)' }
const texto: CSSProperties = { margin: '4px 0 0', fontSize: '14px', color: 'var(--text-2)', lineHeight: 1.45 }
const etiqueta: CSSProperties = { display: 'block', fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', margin: '16px 0 4px' }
const fila: CSSProperties = { display: 'flex', alignItems: 'center', gap: '12px', minHeight: '44px', fontSize: '16px', color: 'var(--text)' }
const avisoPendiente: CSSProperties = {
  margin: '12px 0 0',
  padding: '12px 14px',
  borderRadius: '10px',
  border: '1px solid var(--brand-on-bg)',
  fontSize: '15px',
  fontWeight: 600,
  color: 'var(--text)',
  lineHeight: 1.45,
}
const numero: CSSProperties = { width: '24px', flexShrink: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }

function etiquetaDelCandidato(t: TorneoVinculable): string {
  const fecha = t.date_start ? ` · ${formatDate(t.date_start)}` : ''
  const borrador = t.status === 'draft' ? ' · borrador' : ''
  return `${t.name}${fecha}${borrador}`
}

export function TorneoDosFormatosCard({ dos, tournamentName, unionPendiente = null, sinTitulo = false }: Props) {
  const ids = useId()
  const [otroId, setOtroId] = useState(unionPendiente?.otroTorneoId ?? '')
  const [nombre, setNombre] = useState(unionPendiente?.nombre ?? '')
  const [nombreTocado, setNombreTocado] = useState(unionPendiente !== null)
  const [esteArriba, setEsteArriba] = useState(unionPendiente === null)
  const [confirmarDesvincular, setConfirmarDesvincular] = useState(false)
  // Renombrar conserva el slug: el link de la portada ya enviado sigue sirviendo (Fable F v1, P2-9).
  const [nombreNuevo, setNombreNuevo] = useState<string | null>(null)

  const otro = dos.candidatos.find(t => t.id === otroId) ?? null
  // El nombre sugerido sigue al torneo elegido hasta que el organizador lo escribe a mano.
  const nombreDelEvento = nombreTocado ? nombre : otro ? nombreSugeridoDelEvento(tournamentName, otro.name) : ''

  if (dos.cargando) {
    return (
      <section style={tarjeta} aria-busy="true" data-testid="dos-formatos-cargando">
        <h2 style={titulo}>{TITULO_UNIR_EN_EVENTO}</h2>
        <p style={texto}>Cargando…</p>
      </section>
    )
  }

  if (dos.errorDeCarga) {
    return (
      <section style={tarjeta} data-testid="dos-formatos-error">
        <h2 style={titulo}>Evento de dos torneos</h2>
        <p style={texto}>No pudimos ver si este torneo está en un evento. Revisa tu conexión.</p>
        <div style={{ marginTop: '12px' }}>
          <Button variant="nav" onClick={() => void dos.recargar()}>Reintentar</Button>
        </div>
      </section>
    )
  }

  // Ya unidos, el evento se maneja desde su panel (`AjustesDelEvento`): esta tarjeta solo rescata una unión pendiente.
  if (dos.vinculo) return null

  const nombreValido = nombreDelEventoValido(nombreDelEvento)
  const mismaFecha = dos.candidatos.filter(t => t.mismaFecha)
  const otrasFechas = dos.candidatos.filter(t => !t.mismaFecha)

  return (
    <section style={tarjeta} data-testid="dos-formatos-sin-vinculo">
      {!sinTitulo && <h2 style={titulo}>{TITULO_UNIR_EN_EVENTO}</h2>}
      <p style={texto}>Si se juega el mismo día junto a otro torneo tuyo, únelos: quedan en una portada con un botón para cada uno.</p>
      {unionPendiente && (
        <p role="alert" style={avisoPendiente} data-testid="dos-formatos-union-pendiente">
          {dos.candidatos.some(t => t.id === unionPendiente.otroTorneoId)
            ? `No se alcanzó a unir a «${unionPendiente.nombre}». Revisa abajo y toca «Unir en un evento».`
            : `No se alcanzó a unir a «${unionPendiente.nombre}», y el otro torneo no aparece entre tus torneos libres. Elígelo abajo si está, o únelos desde su panel.`}
        </p>
      )}

      {dos.candidatos.length === 0 ? (
        <p style={{ ...texto, marginTop: '12px' }}>No tienes otro torneo libre para unir.</p>
      ) : (
        <>
          <label htmlFor={`${ids}-otro`} style={etiqueta}>Se juega junto a</label>
          <select
            id={`${ids}-otro`}
            value={otroId}
            onChange={e => setOtroId(e.target.value)}
            style={{ ...inputStyle, width: '100%' }}
          >
            <option value="">Elige un torneo</option>
            {mismaFecha.length > 0 && (
              <optgroup label="Misma fecha">
                {mismaFecha.map(t => <option key={t.id} value={t.id}>{etiquetaDelCandidato(t)}</option>)}
              </optgroup>
            )}
            {otrasFechas.length > 0 && (
              <optgroup label={mismaFecha.length > 0 ? 'Otras fechas' : 'Tus torneos'}>
                {otrasFechas.map(t => <option key={t.id} value={t.id}>{etiquetaDelCandidato(t)}</option>)}
              </optgroup>
            )}
          </select>

          {otro && (
            <>
              <label htmlFor={`${ids}-nombre`} style={etiqueta}>Nombre del evento</label>
              <input
                id={`${ids}-nombre`}
                value={nombreDelEvento}
                maxLength={NOMBRE_EVENTO_MAX}
                onChange={e => { setNombre(e.target.value); setNombreTocado(true) }}
                style={{ ...inputStyle, width: '100%' }}
              />

              <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
                {/* margin no aplica en <legend>: el aire va como padding (Fable F v1, P2-11). */}
                <legend style={{ ...etiqueta, margin: 0, padding: '16px 0 4px' }}>Arriba en la portada (se juega primero)</legend>
                {[{ arriba: true, nombre: tournamentName }, { arriba: false, nombre: otro.name }].map(op => (
                  <label key={String(op.arriba)} style={{ ...fila, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name={`${ids}-orden`}
                      checked={esteArriba === op.arriba}
                      onChange={() => setEsteArriba(op.arriba)}
                      style={{ width: '20px', height: '20px', accentColor: 'var(--brand)' }}
                    />
                    <span>{op.nombre}</span>
                  </label>
                ))}
              </fieldset>

              {dos.error && <p role="alert" style={{ ...texto, color: 'var(--status-closed-fg)' }}>{dos.error}</p>}
              <div style={{ marginTop: '16px' }}>
                <Button
                  variant="nav"
                  fullWidth
                  loading={dos.guardando}
                  disabled={!nombreValido}
                  onClick={async () => {
                    const ok = await dos.vincular(otro.id, nombreDelEvento, esteArriba)
                    if (ok) { setOtroId(''); setNombre(''); setNombreTocado(false); setEsteArriba(true); quitarUnionPendienteDeLaUrl() }
                  }}
                >
                  Unir en un evento
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
