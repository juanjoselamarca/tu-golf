// Portada del «Torneo dos formatos» (/evento/[slug]): nombre del evento, fecha, cancha y un botón grande por torneo,
// en el orden guardado (arriba el que se juega primero). Cada botón lleva a la ficha normal /torneo/[slug].
// Primera pantalla del jugador que abre el link de WhatsApp: una mano, al sol, modo claro y oscuro por tokens.

import Link from 'next/link'
import type { CSSProperties } from 'react'
import { ChevronRight } from '@/components/icons'
import { formatDate } from '@/lib/format'
import { badgeDelTorneo } from '@/golf/tournament-status'
import { bajadaDelTorneo, botonAbierto, mismaFechaDeInicio } from '@/golf/torneo/dos-formatos'
import { canchaDelTorneo, type EventoDosFormatos, type TorneoDelEvento } from '@/lib/data/torneos-dos-formatos'

interface Props {
  evento: EventoDosFormatos
  /** «Ahora» del servidor: el badge de cada torneo depende de la fecha (en vivo, finalizado). */
  ahora: Date
}

const boton: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  minHeight: '88px',
  padding: '16px',
  borderRadius: '16px',
  border: '1px solid var(--border-md)',
  background: 'var(--bg-surface)',
  color: 'var(--text)',
  textDecoration: 'none',
  WebkitTapHighlightColor: 'transparent',
}

function ContenidoDelBoton({ torneo, ahora, abierto, conFecha }: {
  torneo: TorneoDelEvento; ahora: Date; abierto: boolean; conFecha: boolean
}) {
  const badge = badgeDelTorneo(torneo, ahora, 'player', 'lista')
  return (
    <>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: '18px', fontWeight: 600, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
          {torneo.name}
        </span>
        <span style={{ display: 'block', marginTop: '4px', fontSize: '14px', color: 'var(--text-2)' }}>
          {bajadaDelTorneo(torneo)}
          {conFecha && torneo.date_start ? ` · ${formatDate(torneo.date_start, 'short')}` : null}
        </span>
        <span
          style={{
            display: 'inline-block',
            marginTop: '8px',
            padding: '2px 8px',
            borderRadius: '999px',
            fontSize: '13px',
            fontWeight: 500,
            background: abierto ? badge.bg : 'var(--status-draft-bg)',
            color: abierto ? badge.fg : 'var(--status-draft-fg)',
          }}
        >
          {abierto ? badge.label : 'Todavía no abre'}
        </span>
      </span>
      {abierto && <ChevronRight size={24} strokeWidth={1.75} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--text-2)' }} />}
    </>
  )
}

export function PortadaDosFormatos({ evento, ahora }: Props) {
  // Fechas distintas (el selector permite «Otras fechas»): la cabecera no afirma una sola; cada botón lleva la suya.
  const mismaFecha = mismaFechaDeInicio(evento.primero.date_start, evento.segundo.date_start)
  const fecha = mismaFecha && evento.primero.date_start ? formatDate(evento.primero.date_start, 'long') : null
  const cancha = canchaDelTorneo(evento.primero)
  const datos = [fecha, cancha].filter(Boolean).join(' · ')

  return (
    <main style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)' }}>
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '32px 16px 48px' }}>
        <p style={{ margin: 0, fontSize: '13px', fontWeight: 500, color: 'var(--text-2)' }}>Torneo dos formatos</p>
        <h1 style={{ margin: '8px 0 0', fontFamily: 'var(--font-playfair), serif', fontSize: '28px', fontWeight: 600, lineHeight: 1.2, overflowWrap: 'anywhere' }}>
          {evento.nombre}
        </h1>
        {datos && <p style={{ margin: '8px 0 0', fontSize: '16px', color: 'var(--text-2)' }}>{datos}</p>}

        <nav aria-label="Torneos del evento" style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '24px' }}>
          {[evento.primero, evento.segundo].map(torneo => {
            const abierto = botonAbierto(torneo)
            return abierto ? (
              <Link key={torneo.id} href={`/torneo/${torneo.slug}`} style={boton} data-testid="portada-boton">
                <ContenidoDelBoton torneo={torneo} ahora={ahora} abierto conFecha={!mismaFecha} />
              </Link>
            ) : (
              <div key={torneo.id} role="link" aria-disabled="true" style={{ ...boton, color: 'var(--text-2)', borderStyle: 'dashed' }} data-testid="portada-boton-cerrado">
                <ContenidoDelBoton torneo={torneo} ahora={ahora} abierto={false} conFecha={!mismaFecha} />
              </div>
            )
          })}
        </nav>
      </div>
    </main>
  )
}
