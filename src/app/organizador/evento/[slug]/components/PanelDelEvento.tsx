'use client'

import Link from 'next/link'
import { Calendar, Flag, Share2 } from 'lucide-react'
import { ShareButton } from '@/components/share/ShareButton'
import { buttonClassName } from '@/components/ui/button-classes'
import { useToast } from '@/hooks/useToast'
import { buildInvitacionAlTorneoShare } from '@/golf/share/payload'
import { portadaCompartible } from '@/golf/torneo/dos-formatos'
import { rutaDeLaPortadaParaRevisar, VOLVER_A_MIS_TORNEOS } from '@/golf/torneo/entrada-del-evento'
import type { PanelDelEvento as Datos } from '@/lib/data/panel-del-evento'
import { formatDate } from '@/lib/format'
import { stripGenderMarker } from '@/golf/courses/course-name'
import { conInscripcionesAbiertas, resumenDelTorneoEnElEvento } from '../resumen-del-torneo'
import { useAbrirInscripciones } from '../hooks/useAbrirInscripciones'
import { TorneoDelEventoCard } from './TorneoDelEventoCard'

/** Con algún torneo en borrador la portada todavía no se abre a nadie: el ícono lo dice en vez de compartir. */
export const TEXTO_PORTADA_SIN_LINK = 'El link se activa al abrir inscripciones de los dos torneos'

/**
 * Panel del evento de dos formatos (Juanjo 9-dic): el evento y sus dos torneos en el orden de la portada, cada uno con
 * su estado, lo armado y sus acciones. Desde acá se prepara cada torneo y se inicia cada uno cuando esté listo.
 */
export function PanelDelEvento({ evento }: { evento: Datos }) {
  const { showInfo } = useToast()
  const { abriendo, abiertos, abrir } = useAbrirInscripciones()
  // Lo abierto acá se ve abierto al tiro: la relectura de la página llega después y el botón no puede volver entretanto.
  const primero = conInscripcionesAbiertas(evento.torneos[0], abiertos)
  const segundo = conInscripcionesAbiertas(evento.torneos[1], abiertos)
  const torneos = [primero, segundo]
  const compartible = portadaCompartible(primero, segundo)
  const compartir = compartible
    ? buildInvitacionAlTorneoShare({ tournamentName: evento.nombre, slug: primero.slug, portada: { slug: evento.slug, nombre: evento.nombre } })
    : null
  const cancha = primero.cancha ? stripGenderMarker(primero.cancha) || primero.cancha : null
  const fecha = primero.date_start ? formatDate(primero.date_start, 'short') : null
  const icono = (
    <>
      <Share2 aria-hidden="true" style={{ width: 22, height: 22 }} />
      <span className="sr-only">Compartir link del evento</span>
    </>
  )

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)', paddingBottom: 'calc(100px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="mx-auto max-w-[640px] px-4 pt-3">
        <div className="flex items-center justify-between gap-2">
          <Link href={VOLVER_A_MIS_TORNEOS.href} className="inline-flex min-h-[44px] items-center gap-1.5 text-[15px]" style={{ color: 'var(--text-2)' }}>
            <span aria-hidden="true" style={{ fontSize: 18 }}>←</span> {VOLVER_A_MIS_TORNEOS.texto}
          </Link>
          {compartir ? (
            <ShareButton payload={compartir} variant="ghost" size="md" className="!px-0 w-12">{icono}</ShareButton>
          ) : (
            <button
              type="button"
              onClick={() => showInfo(TEXTO_PORTADA_SIN_LINK, 'Ábrelas en cada torneo.')}
              className={`${buttonClassName({ variant: 'ghost', size: 'md' })} !px-0 w-12`}
              style={{ color: 'var(--text-2)' }}
            >
              {icono}
            </button>
          )}
        </div>

        <p className="mt-1 text-[13px] font-semibold" style={{ color: 'var(--text-2)' }}>Evento · 2 torneos</p>
        <h1
          className="mt-0.5 text-[30px] leading-tight"
          style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', color: 'var(--text)', overflowWrap: 'anywhere' }}
        >
          {evento.nombre}
        </h1>
        {(cancha || fecha) && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" style={{ color: 'var(--text-2)' }}>
            {fecha && (
              <span className="inline-flex items-center gap-1.5">
                <Calendar size={16} aria-hidden="true" />{fecha}
              </span>
            )}
            {cancha && (
              <span className="inline-flex items-center gap-1.5">
                <Flag size={16} aria-hidden="true" />{cancha}
              </span>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-col gap-3">
          {torneos.map((t, i) => (
            <TorneoDelEventoCard
              key={t.id}
              orden={i + 1}
              resumen={resumenDelTorneoEnElEvento(t, evento.nombre)}
              abriendo={abriendo === t.id}
              ocupado={abriendo !== null}
              onAbrirInscripciones={() => void abrir(t.id)}
            />
          ))}
        </div>

        <Link
          href={rutaDeLaPortadaParaRevisar(evento.slug)}
          className={`${buttonClassName({ variant: 'ghost', fullWidth: true })} mt-4`}
          data-testid="panel-evento-portada"
        >
          Ver portada del evento
        </Link>
      </div>
    </div>
  )
}
