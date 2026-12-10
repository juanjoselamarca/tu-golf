'use client'

// Cabecera del en vivo de un torneo que es parte de un evento de dos formatos (LB Open), en línea con la portada B
// (Juanjo 10-dic): la foto del evento a todo el ancho (`BandaDelEvento`, la misma de la portada) con, sobre la foto limpia,
// «‹» de vuelta a la portada o, si no es pública, a la ficha del torneo (la ÚNICA salida hacia atrás del en vivo), el
// estado («En vivo», «Por empezar», «Finalizado») y compartir; abajo, sobre el velo, el evento, el NOMBRE DEL TORNEO y
// «día · club · hace N min» (la antigüedad, solo pasado el minuto). Debajo, las pestañas que cambian entre los dos
// torneos, simétricas y con el nombre completo (Juanjo 10-dic: «LB PADRE E HIJO 2…»).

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
import { BandaDelEvento, FONDO_SOBRE_LA_FOTO, SOMBRA_DEL_TITULO, TEXTO_2_SOBRE_LA_FOTO } from './BandaDelEvento'

/** Botón sobre la foto (volver, compartir): 44 px, velo propio para leerse sobre cualquier foto. */
/** Alto de la foto del en vivo (variante B, 390 px de ancho): la copa sigue a la vista sin desplazar. */
export const ALTO_DE_LA_FOTO_DEL_EN_VIVO_PX = 304

/** Pastilla de estado sobre la foto (navy propio, se lee sobre cualquier foto). */
const PASTILLA_SOBRE_LA_FOTO = {
  display: 'inline-flex', alignItems: 'center', gap: '6px', minHeight: '32px', padding: '0 12px', whiteSpace: 'nowrap',
  borderRadius: '999px', background: FONDO_SOBRE_LA_FOTO, fontSize: '13px', fontWeight: 600, color: '#ffffff',
} as const

const BOTON_DE_LA_BANDA = {
  flex: 'none', width: '44px', height: '44px', borderRadius: '12px', display: 'inline-flex', alignItems: 'center',
  justifyContent: 'center', background: FONDO_SOBRE_LA_FOTO, border: '1px solid rgba(255,255,255,0.24)',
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
  const club = evento.cancha ? cleanCourseName(evento.cancha) : null
  const datos = [
    evento.fecha ? formatDate(evento.fecha, 'dia-semana') : null,
    // El nombre del club como lo publica FedeGolf, entero («C.G. Los Leones»); sin club, la cancha limpia.
    club ? club.clubName || club.displayName : null,
    enVivo && ahora > 0 ? frescuraVisible(lastUpdate, ahora) : null,
  ].filter(Boolean).join(' · ')
  // «Jueves 10 dic · …»: abre la línea, con mayúscula.
  const linea = datos ? datos.charAt(0).toLocaleUpperCase('es-CL') + datos.slice(1) : ''
  // El título es el torneo que se mira (el evento va chico encima): con dos torneos, el nombre del evento solo no dice cuál.
  const nombreDelTorneo = evento.pestanas.find(p => p.actual)?.etiqueta ?? torneo.name
  const porEmpezar = estado === 'por_jugar'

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
      style={BOTON_DE_LA_BANDA}
      data-testid="cabecera-del-evento-portada"
    >
      <ChevronLeft size={24} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <BandaDelEvento
        foto={evento.foto}
        minHeight={ALTO_DE_LA_FOTO_DEL_EN_VIVO_PX}
        testId="cabecera-del-evento"
        style={{ margin: '-24px -16px 0' }}
        sobreLaFoto={
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 16px 0' }}>
            {atras}
            {enVivo && (
              <span style={PASTILLA_SOBRE_LA_FOTO} data-testid="cabecera-del-evento-en-vivo">
                <span aria-hidden style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#4ade80', flex: 'none' }} />
                En vivo
              </span>
            )}
            {terminado && <span style={PASTILLA_SOBRE_LA_FOTO} data-testid="cabecera-del-evento-terminado">{terminado}</span>}
            {porEmpezar && <span style={PASTILLA_SOBRE_LA_FOTO} data-testid="cabecera-del-evento-por-empezar">Por empezar</span>}
            <span style={{ flex: 1 }} />
            <ShareButton
              payload={evento.portadaPublica ? payloadParaSeguirElEvento(evento) : enlacesDeTorneo(torneo.slug, torneo.name).seguir}
              renderTrigger={abrir => (
                <button
                  type="button"
                  onClick={abrir}
                  aria-label="Compartir"
                  data-testid="cabecera-del-evento-compartir"
                  className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={BOTON_DE_LA_BANDA}
                >
                  <Share2 size={20} strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            />
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: '13px', fontWeight: 500, color: TEXTO_2_SOBRE_LA_FOTO, overflowWrap: 'anywhere' }} data-testid="cabecera-del-evento-evento">
            {evento.nombre}
          </p>
          <h1 style={{ margin: 0, color: '#ffffff', fontFamily: "var(--font-playfair, 'Playfair Display', serif)", fontSize: '28px', fontWeight: 600, lineHeight: 1.15, overflowWrap: 'anywhere', textShadow: SOMBRA_DEL_TITULO }}>
            {nombreDelTorneo}
          </h1>
          {linea && <p className="num" style={{ margin: '2px 0 0', fontSize: '14px', color: TEXTO_2_SOBRE_LA_FOTO }}>{linea}</p>}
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
