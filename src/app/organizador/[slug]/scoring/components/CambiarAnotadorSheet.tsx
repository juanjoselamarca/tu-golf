'use client'

// Hoja «¿Quién anota?» de la tarjeta de un grupo: el organizador la toma (anota y corrige él) o se la pasa a un
// jugador con cuenta de la salida u otra cuenta de Golfers+ que no juegue (buscador: si al anotador se le acabó la
// batería). Los avisos van dentro de la hoja, nunca en una franja.

import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { buttonClassName } from '@/components/ui/button-classes'
import { admiteCambioDeAnotador } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { textoDeQuienAnota } from '@/golf/torneo/quien-anota'
import { COPY_OTRO_USUARIO } from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { BuscadorDeAnotador } from '../../jugadores/components/BuscadorDeAnotador'
import {
  advertenciaDelCambio, opcionesDeAnotador, textoListoAhoraAnota, textoMandarLinkA, whatsappDelAnotadorVigente, type UseCambiarAnotadorReturn,
} from '../hooks/useCambiarAnotador'
import { FONT_SIZE } from '@/lib/font-size'

const textoChico = { margin: 0, fontSize: FONT_SIZE.small, lineHeight: 1.45, color: 'var(--text-2)' } as const
// Botón grande cuyo texto lleva un nombre: con un nombre largo crece en vez de desbordarse (el `h-14` del tamaño lg es
// fijo). Nunca baja de 56 px (≥44 px táctil).
const botonQueCrece = { height: 'auto', minHeight: '56px', paddingTop: '8px', paddingBottom: '8px', textAlign: 'center', overflowWrap: 'anywhere' } as const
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
  background: 'transparent', color: 'var(--text)', fontFamily: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600, cursor: 'pointer',
} as const

/** Tras pasar a «Listo», los toques de este plazo no cierran la hoja (el segundo toque del doble toque con guante). */
export const GRACIA_CIERRE_HECHO_MS = 500

export function CambiarAnotadorSheet({ cambio, userId }: { cambio: UseCambiarAnotadorReturn; userId: string | null }) {
  const { tarjeta, elegido, envio } = cambio
  const hecho = tarjeta !== null && envio.estado === 'hecho'
  const hechoDesde = useRef<number | null>(null)
  const tituloHecho = useRef<HTMLHeadingElement>(null)
  // El grupo cuya hoja tiene abierto el buscador «Otro usuario de Golfers+…»: abrir la hoja de otro grupo no lo hereda.
  const [buscandoEn, setBuscandoEn] = useState<string | null>(null)
  const buscando = tarjeta !== null && buscandoEn === tarjeta.grupoId
  const setBuscando = (abrir: boolean) => setBuscandoEn(abrir && tarjeta ? tarjeta.grupoId : null)
  useEffect(() => {
    hechoDesde.current = hecho ? Date.now() : null
    // El foco va al título: el lector de pantalla anuncia «Listo: ahora anota …» (el botón que se tocó ya no existe).
    if (hecho) tituloHecho.current?.focus()
  }, [hecho])
  const cerrarHecho = () => {
    if (hechoDesde.current !== null && Date.now() - hechoDesde.current < GRACIA_CIERRE_HECHO_MS) return
    cambio.cerrar()
  }

  // Al cerrar la hoja se cierra también el buscador: reabrirla no lo trae abierto con el teclado encima.
  if (!tarjeta && buscandoEn !== null) setBuscandoEn(null)
  if (!tarjeta) return null
  const enviando = envio.estado === 'enviando'
  const abierta = admiteCambioDeAnotador(tarjeta)
  const opciones = abierta ? opcionesDeAnotador(tarjeta, userId, cambio.otro) : []
  const elegida = opciones.find((o) => o.userId === elegido) ?? null
  const etiqueta = `Quién anota ${tarjeta.nombre}`
  const advertencia = advertenciaDelCambio(tarjeta)
  // Solo sin una elección en curso ni aviso: con otra persona marcada, el link al que anota hoy confunde.
  const whatsappVigente = abierta && elegido === null && envio.estado === 'listo' ? whatsappDelAnotadorVigente(tarjeta, userId) : null

  if (envio.estado === 'hecho') {
    // La tarjeta pasó a un jugador: se le avisa por WhatsApp con el link a su tarjeta (el contacto se elige en WhatsApp).
    return (
      <BottomSheet abierto onCerrar={cerrarHecho} etiqueta={etiqueta}>
        <div role="status">
          <h2 ref={tituloHecho} tabIndex={-1} style={{ margin: '0 0 6px', fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere', outline: 'none' }}>
            {textoListoAhoraAnota(envio.nombre)}
          </h2>
        </div>
        <p style={{ ...textoChico, marginBottom: '16px' }}>Mándale el link para que abra la tarjeta de {tarjeta.nombre}.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {envio.whatsapp && (
            <a href={envio.whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })}>
              Mandar link por WhatsApp
            </a>
          )}
          <Button type="button" variant="nav" size="lg" fullWidth onClick={cerrarHecho}>Cerrar</Button>
        </div>
      </BottomSheet>
    )
  }

  return (
    <BottomSheet abierto onCerrar={cambio.cerrar} etiqueta={etiqueta}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '4px' }}>
        <h2 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>¿Quién anota {tarjeta.nombre}?</h2>
        <button type="button" onClick={cambio.cerrar} style={botonTexto}>Cerrar</button>
      </div>
      <p style={{ ...textoChico, marginBottom: '14px' }}>{textoDeQuienAnota(tarjeta, userId) ?? 'Sin anotador fijo'}</p>

      {/* La tarjeta ya la anota un jugador: el link se recupera aunque la confirmación se haya cerrado. */}
      {whatsappVigente && (
        <a
          href={whatsappVigente.url}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClassName({ variant: 'nav', size: 'lg', fullWidth: true })}
          style={{ ...botonQueCrece, marginBottom: '14px' }}
        >
          {textoMandarLinkA(whatsappVigente.nombre)}
        </a>
      )}

      {envio.estado === 'aviso' && (
        <p role="alert" style={{ margin: '0 0 14px', fontSize: FONT_SIZE.body, fontWeight: 600, lineHeight: 1.4, color: 'var(--status-closed-fg)' }}>
          {envio.mensaje}
        </p>
      )}

      {abierta && (
        <>
          {/* Arriba de la lista: con varias salidas a la misma hora la lista es larga y no queda bajo el scroll. */}
          <p style={advertencia.irreversible
            ? { ...textoChico, marginBottom: '12px', fontWeight: 600, color: 'var(--text)' }
            : { ...textoChico, marginBottom: '12px' }}
          >
            {advertencia.texto}
          </p>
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
                    <span style={{ display: 'block', fontSize: FONT_SIZE.body, fontWeight: 600 }}>{o.esYo ? 'Tomar la tarjeta' : o.nombre}</span>
                    {o.esYo && <span style={{ display: 'block', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>Anotas y corriges tú.</span>}
                    {o.grupo && <span style={{ display: 'block', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>Juega en {o.grupo}</span>}
                  </span>
                  {o.anotaAhora
                    ? <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)', flexShrink: 0 }}>Anota ahora</span>
                    : <PuntoDeOpcion marcada={marcada} />}
                </button>
              )
            })}
          </div>
          {opciones.length === 1 && (
            <p style={{ ...textoChico, marginTop: '8px' }}>Nadie más de la salida tiene cuenta en Golfers+.</p>
          )}
          {/* Fuera del grupo de opciones: abre el buscador, no elige a nadie. */}
          {buscando ? (
            <BuscadorDeAnotador
              grupo={tarjeta.nombre}
              motivoParaNoElegir={cambio.motivoParaNoElegir}
              onElegir={(perfil) => { setBuscando(false); cambio.elegirOtro(perfil) }}
              onCancelar={() => setBuscando(false)}
            />
          ) : (
            <Button type="button" variant="nav" size="lg" fullWidth disabled={enviando} onClick={() => setBuscando(true)} style={{ marginTop: '8px' }}>
              {COPY_OTRO_USUARIO}
            </Button>
          )}

          <div style={{ marginTop: '16px' }}>
            <Button
              type="button"
              variant="commit"
              size="lg"
              fullWidth
              loading={enviando}
              disabled={!elegida}
              onClick={() => { void cambio.confirmar() }}
              style={botonQueCrece}
            >
              <span style={{ overflowWrap: 'anywhere' }}>
                {!elegida ? 'Elige quién anota' : elegida.esYo ? 'Tomar la tarjeta' : `Pasarle la tarjeta a ${elegida.nombre}`}
              </span>
            </Button>
          </div>
        </>
      )}
    </BottomSheet>
  )
}
