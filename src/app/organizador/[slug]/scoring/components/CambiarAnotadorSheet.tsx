'use client'

// Hoja «¿Quién anota?» de la tarjeta de un grupo: el organizador la toma (anota y corrige él) o se la pasa a un
// jugador con cuenta de la salida. Los avisos van dentro de la hoja, nunca en una franja.

import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { admiteCambioDeAnotador } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { textoDeQuienAnota } from '@/golf/torneo/quien-anota'
import { advertenciaDelCambio, opcionesDeAnotador, type UseCambiarAnotadorReturn } from '../hooks/useCambiarAnotador'

const textoChico = { margin: 0, fontSize: '14px', lineHeight: 1.45, color: 'var(--text-2)' } as const
/** Indicador de la opción (punto de radio): la marcada no se distingue solo por el borde. */
function PuntoDeOpcion({ marcada }: { marcada: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        flexShrink: 0, width: '22px', height: '22px', borderRadius: '50%', boxSizing: 'border-box',
        border: `2px solid ${marcada ? 'var(--brand-on-bg)' : 'var(--text-3)'}`,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      {marcada && <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--brand-on-bg)' }} />}
    </span>
  )
}

const botonTexto = {
  minHeight: '44px', minWidth: '44px', padding: '0 12px', borderRadius: '12px', border: '1px solid var(--border-md)',
  background: 'transparent', color: 'var(--text)', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, cursor: 'pointer',
} as const

export function CambiarAnotadorSheet({ cambio, userId }: { cambio: UseCambiarAnotadorReturn; userId: string | null }) {
  const { tarjeta, elegido, envio } = cambio
  if (!tarjeta) return null
  const enviando = envio.estado === 'enviando'
  const abierta = admiteCambioDeAnotador(tarjeta)
  const opciones = abierta ? opcionesDeAnotador(tarjeta, userId) : []
  const elegida = opciones.find((o) => o.userId === elegido) ?? null
  const etiqueta = `Quién anota ${tarjeta.nombre}`
  const advertencia = advertenciaDelCambio(tarjeta)

  return (
    <BottomSheet abierto onCerrar={cambio.cerrar} etiqueta={etiqueta}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '4px' }}>
        <h2 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>¿Quién anota {tarjeta.nombre}?</h2>
        <button type="button" onClick={cambio.cerrar} style={botonTexto}>Cerrar</button>
      </div>
      <p style={{ ...textoChico, marginBottom: '14px' }}>{textoDeQuienAnota(tarjeta, userId) ?? 'Sin anotador fijo'}</p>

      {envio.estado === 'aviso' && (
        <p role="alert" style={{ margin: '0 0 14px', fontSize: '15px', fontWeight: 600, lineHeight: 1.4, color: 'var(--status-closed-fg)' }}>
          {envio.mensaje}
        </p>
      )}

      {abierta && (
        <>
          <div role="group" aria-label="Quién anota" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {opciones.map((o) => {
              const marcada = o.userId === elegido
              return (
                <button
                  key={o.userId}
                  type="button"
                  aria-pressed={marcada}
                  disabled={o.anotaAhora || enviando}
                  onClick={() => cambio.elegir(o.userId)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '12px', minHeight: '56px', padding: '8px 14px', textAlign: 'left',
                    borderRadius: '12px', fontFamily: 'inherit', cursor: o.anotaAhora ? 'default' : 'pointer',
                    background: marcada ? 'var(--card-bg)' : 'transparent',
                    // 2px en las dos (sin salto al marcar); la no marcada con --text-3, visible al sol (≥3:1).
                    border: `2px solid ${marcada ? 'var(--brand-on-bg)' : o.anotaAhora ? 'var(--border-md)' : 'var(--text-3)'}`,
                    color: 'var(--text)',
                  }}
                >
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                    <span style={{ display: 'block', fontSize: '16px', fontWeight: 600 }}>{o.esYo ? 'Tomar la tarjeta' : o.nombre}</span>
                    {o.esYo && <span style={{ display: 'block', fontSize: '14px', color: 'var(--text-2)' }}>Anotas y corriges tú.</span>}
                    {o.grupo && <span style={{ display: 'block', fontSize: '14px', color: 'var(--text-2)' }}>Juega en {o.grupo}</span>}
                  </span>
                  {o.anotaAhora
                    ? <span style={{ fontSize: '14px', color: 'var(--text-2)', flexShrink: 0 }}>Anota ahora</span>
                    : <PuntoDeOpcion marcada={marcada} />}
                </button>
              )
            })}
          </div>
          {opciones.length === 1 && (
            <p style={{ ...textoChico, marginTop: '8px' }}>Nadie más de la salida tiene cuenta en Golfers+.</p>
          )}

          <p style={advertencia.irreversible
            ? { ...textoChico, margin: '16px 0', fontWeight: 600, color: 'var(--text)' }
            : { ...textoChico, margin: '16px 0' }}
          >
            {advertencia.texto}
          </p>

          <Button
            type="button"
            variant="commit"
            size="lg"
            fullWidth
            loading={enviando}
            disabled={!elegida}
            onClick={() => { void cambio.confirmar() }}
          >
            <span style={{ overflowWrap: 'anywhere' }}>
              {!elegida ? 'Elige quién anota' : elegida.esYo ? 'Tomar la tarjeta' : `Pasarle la tarjeta a ${elegida.nombre}`}
            </span>
          </Button>
        </>
      )}
    </BottomSheet>
  )
}
