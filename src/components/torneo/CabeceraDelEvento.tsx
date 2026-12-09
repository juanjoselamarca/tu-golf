'use client'

// Cabecera oscura del en vivo de un torneo que es parte de un evento de dos formatos (LB Open, diseño v26 · 10 y 11):
// sello, nombre del evento, «EN VIVO», «cancha · fecha · hace N min» (la antigüedad, solo pasado el minuto), compartir y las pestañas que cambian entre los dos
// torneos del evento. El sello y el nombre vuelven a la portada. La misma banda oscura en modo claro y oscuro (es la
// identidad del evento).

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { formatDate, frescuraVisible } from '@/lib/format'
import type { EventoDelEnVivo } from '@/golf/torneo/dos-formatos'
import { badgeDelTorneo } from '@/golf/tournament-status'
import type { EstadoDelTorneo, TorneoConFechas } from '@/golf/tournament-live-status'
import { cleanCourseName } from '@/components/course-selector/nombre-cancha'
import { rutaDelEvento } from '@/golf/torneo/entrada-del-evento'
import { payloadParaSeguirElEvento } from '@/lib/torneo/compartir-el-evento'
import { ShareButton } from '@/components/share/ShareButton'
import { enlacesDeTorneo } from '@/components/ronda/OpcionesParaCompartir'
import { Share2 } from '@/components/icons'

/** Sello dorado del evento (bandera en el green), el del diseño aprobado. */
export function SelloDelEvento({ size }: { size: number }) {
  return (
    <span
      aria-hidden
      style={{
        width: size, height: size, borderRadius: '50%', flex: 'none', background: '#070d18',
        boxShadow: 'inset 0 0 0 2px var(--brand-gold)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <svg width={Math.round(size * 0.55)} height={Math.round(size * 0.55)} viewBox="0 0 24 24" style={{ display: 'block' }}>
        <path d="M10 20V3" stroke="var(--brand-gold)" strokeWidth="1.75" strokeLinecap="round" />
        <path d="M10.5 3.5 19 7l-8.5 3.5z" fill="var(--brand-gold)" />
        <ellipse cx="11" cy="20.5" rx="7" ry="1.8" fill="none" stroke="var(--brand-gold)" strokeWidth="1.5" />
      </svg>
    </span>
  )
}

const MONO = "var(--font-dm-mono, 'DM Mono', monospace)"

export function CabeceraDelEvento({ evento, torneo, estado, lastUpdate }: {
  evento: EventoDelEnVivo
  /** El torneo que se mira: lo que se comparte si la portada todavía no es pública, y su badge al terminar. */
  torneo: TorneoConFechas & { slug: string; name: string }
  /**
   * Estado del torneo que se mira (`estadoDelTorneo`; `en_curso` si está en vivo por su status, `torneoEnVivo`).
   * En curso: «EN VIVO» y la frescura del marcador. Finalizado: pastilla neutra con el label canónico de la ficha
   * («Finalizado» / «Resultados provisorios»), para que nadie lea un evento terminado como si siguiera.
   */
  estado: EstadoDelTorneo
  /** Cuándo se armó lo que se ve (ms). */
  lastUpdate: number
}) {
  const enVivo = estado === 'en_curso'
  const terminado = estado === 'finalizado' ? badgeDelTorneo(torneo, new Date(lastUpdate), 'player', 'ficha').label : null
  // Reloj de la frescura: 0 en el servidor (sin «hace» hasta montar, para no desfasar la hidratación).
  const [ahora, setAhora] = useState(0)
  useEffect(() => {
    if (!enVivo) return
    setAhora(Date.now())
    const tick = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [enVivo])
  const datos = [
    // «C.G. Los Leones - Los Leones (VARONES)» → «Los Leones» (la misma limpieza que el selector de canchas).
    evento.cancha ? cleanCourseName(evento.cancha).displayName : null,
    evento.fecha ? formatDate(evento.fecha, 'dia-mes') : null,
    enVivo && ahora > 0 ? frescuraVisible(lastUpdate, ahora) : null,
  ].filter(Boolean).join(' · ')

  const identidad = (
    <>
      <SelloDelEvento size={40} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, color: '#ffffff', fontFamily: "var(--font-playfair, 'Playfair Display', serif)", fontSize: '24px', fontWeight: 700, lineHeight: 1.2, overflowWrap: 'anywhere' }}>
            {evento.nombre}
          </h1>
          {enVivo && (
            <span
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px', height: '26px', padding: '0 10px', whiteSpace: 'nowrap',
                borderRadius: '999px', border: '1px solid rgba(52,199,123,0.5)', background: 'rgba(31,122,77,0.25)',
                fontSize: '13px', fontWeight: 700, letterSpacing: '0.04em', color: '#6FE0A6',
              }}
            >
              <span aria-hidden style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#34C77B', flex: 'none' }} />
              EN VIVO
            </span>
          )}
          {terminado && (
            <span
              data-testid="cabecera-del-evento-terminado"
              style={{
                display: 'inline-flex', alignItems: 'center', height: '26px', padding: '0 10px', whiteSpace: 'nowrap',
                borderRadius: '999px', border: '1px solid rgba(255,255,255,0.28)', background: 'rgba(255,255,255,0.08)',
                fontSize: '13px', fontWeight: 600, color: '#E4E7EC',
              }}
            >
              {terminado}
            </span>
          )}
        </span>
        {datos && <span style={{ fontFamily: MONO, fontSize: '13px', color: '#C9CDD6' }}>{datos}</span>}
      </div>
    </>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <header
        data-testid="cabecera-del-evento"
        style={{ background: '#070d18', color: '#ffffff', padding: '14px 16px 16px', display: 'flex', alignItems: 'center', gap: '12px', margin: '-24px -16px 0' }}
      >
        {/* Sello y nombre vuelven a la portada (si es pública: si no, al anónimo le daría 404). */}
        {evento.portadaPublica ? (
          <Link
            href={rutaDelEvento(evento.slug)}
            aria-label={`${evento.nombre}: volver a la portada`}
            className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, minHeight: '44px', flex: 1, color: '#ffffff', textDecoration: 'none' }}
            data-testid="cabecera-del-evento-portada"
          >
            {identidad}
          </Link>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>{identidad}</div>
        )}
        <ShareButton
          payload={evento.portadaPublica ? payloadParaSeguirElEvento(evento) : enlacesDeTorneo(torneo.slug, torneo.name).seguir}
          renderTrigger={abrir => (
            <button
              type="button"
              onClick={abrir}
              aria-label="Compartir"
              data-testid="cabecera-del-evento-compartir"
              className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{
                flex: 'none', width: '44px', height: '44px', borderRadius: '12px', display: 'inline-flex', alignItems: 'center',
                justifyContent: 'center', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.16)',
                color: '#ffffff', cursor: 'pointer',
              }}
            >
              <Share2 size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        />
      </header>

      <nav
        aria-label="Torneos del evento"
        style={{ display: 'flex', gap: '4px', padding: '4px', borderRadius: '12px', background: 'var(--surface-soft, rgba(0,0,0,0.04))', border: '1px solid var(--border-md)' }}
      >
        {evento.pestanas.map(p => (
          <Link
            key={p.slug}
            href={`/torneo/${p.slug}/en-vivo`}
            aria-current={p.actual ? 'page' : undefined}
            replace
            className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              flex: 1, minWidth: 0, minHeight: '44px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: '0 8px', textAlign: 'center', fontSize: '15px', textDecoration: 'none',
              fontWeight: p.actual ? 700 : 600,
              color: p.actual ? 'var(--text)' : 'var(--text-2)',
              background: p.actual ? 'var(--bg-surface)' : 'transparent',
              boxShadow: p.actual ? '0 1px 2px rgba(20,25,35,0.08)' : undefined,
            }}
          >
            <span style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.etiqueta}</span>
          </Link>
        ))}
      </nav>
    </div>
  )
}
