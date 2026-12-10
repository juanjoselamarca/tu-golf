'use client'

// Cabecera del en vivo de un torneo que es parte de un evento de dos formatos (LB Open): la foto del evento
// (`BandaDelEvento`, la misma de la portada), «‹» de vuelta a la portada o, si no es pública, a la ficha del torneo
// (la ÚNICA salida hacia atrás del en vivo), nombre del evento, «EN VIVO», «cancha · fecha · hace N min» (la antigüedad, solo pasado el minuto), compartir y las
// pestañas que cambian entre los dos torneos, simétricas y con el nombre completo (Juanjo 10-dic: «LB PADRE E HIJO 2…»).

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { formatDate, frescuraVisible } from '@/lib/format'
import type { EventoDelEnVivo } from '@/golf/torneo/dos-formatos'
import { badgeDelTorneo } from '@/golf/tournament-status'
import type { EstadoDelTorneo, TorneoConFechas } from '@/golf/tournament-live-status'
import { cleanCourseName } from '@/components/course-selector/nombre-cancha'
import { rutaDeLaFichaDelTorneo, rutaDelEvento } from '@/golf/torneo/entrada-del-evento'
import { payloadParaSeguirElEvento } from '@/lib/torneo/compartir-el-evento'
import { ShareButton } from '@/components/share/ShareButton'
import { enlacesDeTorneo } from '@/components/ronda/OpcionesParaCompartir'
import { ChevronLeft, Share2 } from '@/components/icons'
import { BandaDelEvento, SOMBRA_DEL_TITULO } from './BandaDelEvento'

/** Botón sobre la foto (volver, compartir): 44 px, velo propio para leerse sobre cualquier foto. */
const BOTON_DE_LA_BANDA = {
  flex: 'none', width: '44px', height: '44px', borderRadius: '12px', display: 'inline-flex', alignItems: 'center',
  justifyContent: 'center', background: 'rgba(7,13,24,0.45)', border: '1px solid rgba(255,255,255,0.24)',
  color: '#ffffff', cursor: 'pointer', textDecoration: 'none',
} as const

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

  // La vuelta, a la vista y SIEMPRE (antes era el sello y el nombre, un link que nadie veía): a la portada si es pública;
  // si no (al anónimo le daría 404), a la ficha del torneo, que es pública y lleva al evento. Nunca sin salida.
  const vuelta = evento.portadaPublica
    ? { href: rutaDelEvento(evento.slug), nombre: evento.nombre }
    : { href: rutaDeLaFichaDelTorneo(torneo.slug), nombre: torneo.name }
  const atras = (
    <Link
      href={vuelta.href}
      aria-label={`Volver a ${vuelta.nombre}`}
      className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{ ...BOTON_DE_LA_BANDA, marginLeft: '-8px' }}
      data-testid="cabecera-del-evento-portada"
    >
      <ChevronLeft size={24} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <BandaDelEvento foto={evento.foto} minHeight={152} testId="cabecera-del-evento" style={{ margin: '-24px -16px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px 0' }}>
          {atras}
          <ShareButton
            payload={evento.portadaPublica ? payloadParaSeguirElEvento(evento) : enlacesDeTorneo(torneo.slug, torneo.name).seguir}
            renderTrigger={abrir => (
              <button
                type="button"
                onClick={abrir}
                aria-label="Compartir"
                data-testid="cabecera-del-evento-compartir"
                className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                style={{ ...BOTON_DE_LA_BANDA, marginRight: '-8px' }}
              >
                <Share2 size={20} strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '4px 16px 16px', minWidth: 0 }}>
          <h1 style={{ margin: 0, color: '#ffffff', fontFamily: "var(--font-playfair, 'Playfair Display', serif)", fontSize: '28px', fontWeight: 600, lineHeight: 1.15, overflowWrap: 'anywhere', textShadow: SOMBRA_DEL_TITULO }}>
            {evento.nombre}
          </h1>
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '14px', color: '#E4E7EC' }}>
            {enVivo && (
              <span
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px', height: '24px', padding: '0 10px', whiteSpace: 'nowrap',
                  borderRadius: '999px', border: '1px solid rgba(52,199,123,0.6)', background: 'rgba(7,13,24,0.55)',
                  fontSize: '13px', fontWeight: 600, letterSpacing: '0.04em', color: '#6FE0A6',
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
                  display: 'inline-flex', alignItems: 'center', height: '24px', padding: '0 10px', whiteSpace: 'nowrap',
                  borderRadius: '999px', border: '1px solid rgba(255,255,255,0.4)', background: 'rgba(7,13,24,0.55)',
                  fontSize: '13px', fontWeight: 600, color: '#E4E7EC',
                }}
              >
                {terminado}
              </span>
            )}
            {datos && <span className="num">{datos}</span>}
          </span>
        </div>
      </BandaDelEvento>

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
              // Las dos mitades iguales (flex 1 1 0) y el nombre completo: baja a dos líneas antes que cortarse con «…».
              flex: '1 1 0', minWidth: 0, minHeight: '48px', borderRadius: '9px', display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: '6px 8px', textAlign: 'center', fontSize: '14px', lineHeight: 1.2, textDecoration: 'none',
              fontWeight: 600,
              color: p.actual ? 'var(--text)' : 'var(--text-2)',
              background: p.actual ? 'var(--bg-surface)' : 'transparent',
              boxShadow: p.actual ? '0 1px 2px rgba(20,25,35,0.08)' : undefined,
            }}
          >
            <span style={{ minWidth: 0, overflowWrap: 'anywhere', textWrap: 'balance' }}>{p.etiqueta}</span>
          </Link>
        ))}
      </nav>
    </div>
  )
}
