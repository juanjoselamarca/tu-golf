'use client'

import Link from 'next/link'
import { Camera, ChevronLeft } from 'lucide-react'
import { ShareButton } from '@/components/share/ShareButton'
import { buttonClassName } from '@/components/ui/button-classes'
import { Button } from '@/components/ui/Button'
import { torneoEnBorrador, torneoSinEmpezar } from '@/golf/tournament-status'
import { buildInvitacionAlTorneoShare } from '@/golf/share/payload'
import { nombreEnElEvento, portadaCompartible } from '@/golf/torneo/dos-formatos'
import { rutaDeLaFotoDelEvento, rutaDeLaPortadaParaRevisar, VOLVER_A_MIS_TORNEOS } from '@/golf/torneo/entrada-del-evento'
import type { PanelDelEvento as Datos } from '@/lib/data/panel-del-evento'
import { PortadaDosFormatos } from '@/components/torneo/PortadaDosFormatos'
import { BOTON_DE_LA_BANDA, FONDO_SOBRE_LA_FOTO } from '@/components/torneo/BandaDelEvento'
import { conInscripcionesAbiertas, resumenDelTorneoEnElEvento } from '../resumen-del-torneo'
import { useAbrirInscripciones } from '../hooks/useAbrirInscripciones'
import { AccionDelTorneoEnElEvento, PastillaDelOrganizador } from './AccionDelTorneoEnElEvento'
import { AjustesDelEvento } from './AjustesDelEvento'

/** Alto de la foto en el panel: más baja que en la portada (300) para que «Iniciar torneo» del primero quede sobre el
 *  pliegue a 390×844 (condición de Juanjo 10-dic, medida en la captura). */
export const ALTO_DE_LA_FOTO_EN_EL_PANEL_PX = 176

/** Botón redondo de 44 px sobre la foto (volver, cámara). */
const BOTON_SOBRE_LA_FOTO = 'inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-white'

/**
 * Panel del evento de dos formatos: ES la portada (variante B, Juanjo 10-dic: «que sean iguales con distintos botones no
 * más»). Sobre la foto, volver y la cámara para cambiarla; en cada torneo, su estado de organizador, lo armado en una
 * línea y su acción (Preparar con lo que falta, Iniciar torneo, Ver en vivo); abajo, compartir, ver la portada y ajustes.
 */
export function PanelDelEvento({ evento }: { evento: Datos }) {
  const { abriendo, abiertos, abrir } = useAbrirInscripciones()
  // Lo abierto acá se ve abierto al tiro: la relectura de la página llega después y el botón no puede volver entretanto.
  const primero = conInscripcionesAbiertas(evento.torneos[0], abiertos)
  const segundo = conInscripcionesAbiertas(evento.torneos[1], abiertos)
  const torneos = [primero, segundo]
  const compartible = portadaCompartible(primero, segundo)
  const enBorrador = torneos
    .filter((t) => torneoEnBorrador(t.status))
    .map((t) => ({ id: t.id, nombre: nombreEnElEvento(t.name, evento.nombre) }))
  const compartir = compartible
    ? buildInvitacionAlTorneoShare({ tournamentName: evento.nombre, slug: primero.slug, portada: { slug: evento.slug, nombre: evento.nombre } })
    : null
  const resumenes = torneos.map((t) => ({ id: t.id, resumen: resumenDelTorneoEnElEvento(t, evento.nombre) }))
  const portada = {
    ...evento.portada,
    primero: { ...evento.portada.primero, status: primero.status },
    segundo: { ...evento.portada.segundo, status: segundo.status },
  }

  return (
    <div style={{ paddingBottom: 'calc(44px + env(safe-area-inset-bottom, 0px))', background: 'var(--bg)' }} data-testid="panel-del-evento">
      <PortadaDosFormatos
        evento={portada}
        ahora={new Date()}
        organizador={{
          altoDeLaFoto: ALTO_DE_LA_FOTO_EN_EL_PANEL_PX,
          sobreLaFoto: (
            <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-3">
              {/* El mismo volver del en vivo (forma y glifo), sobre la misma banda. */}
              <Link
                href={VOLVER_A_MIS_TORNEOS.href}
                className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                style={BOTON_DE_LA_BANDA}
                aria-label={VOLVER_A_MIS_TORNEOS.texto}
                data-testid="panel-evento-volver"
              >
                <ChevronLeft size={24} strokeWidth={1.75} aria-hidden="true" />
              </Link>
              <Link
                href={rutaDeLaFotoDelEvento(evento.slug)}
                className={BOTON_SOBRE_LA_FOTO}
                style={{ background: FONDO_SOBRE_LA_FOTO }}
                data-testid="panel-evento-cambiar-foto"
              >
                <Camera size={20} aria-hidden="true" /> Foto
              </Link>
            </div>
          ),
          antesDeLosTorneos: enBorrador.length > 0 && (
            // Un solo «Abrir el evento» para los dos (Fable 9-dic): con un torneo en borrador la portada no la ve nadie.
            <section className="mt-4 rounded-2xl border p-4" style={{ background: 'var(--bg-surface)', borderColor: 'var(--brand)' }} data-testid="panel-evento-abrir-evento">
              <h2 className="text-[17px] font-semibold" style={{ color: 'var(--text)' }}>Abrir el evento</h2>
              <p className="mt-1 text-[15px]" style={{ color: 'var(--text-2)' }}>
                {enBorrador.length === 2
                  ? 'Los dos torneos están en borrador: nadie más ve la portada ni el link. Ábrelo para armar la lista y compartirlo.'
                  : `«${enBorrador[0].nombre}» sigue en borrador: la portada y el link no se ven hasta abrirlo.`}
              </p>
              <Button
                variant="commit"
                fullWidth
                className="mt-3"
                loading={abriendo !== null}
                onClick={() => void abrir(enBorrador)}
                data-testid="panel-evento-abrir"
              >
                Abrir el evento
              </Button>
            </section>
          ),
          pastillas: Object.fromEntries(resumenes.map(({ id, resumen }) => [id, <PastillaDelOrganizador key={id} resumen={resumen} />])),
          acciones: Object.fromEntries(resumenes.map(({ id, resumen }) => [id, <AccionDelTorneoEnElEvento key={id} resumen={resumen} />])),
          pie: (
            <div className="mt-6 flex flex-col gap-2">
              {compartir && <ShareButton payload={compartir} label="Compartir link del evento" fullWidth />}
              <Link
                href={rutaDeLaPortadaParaRevisar(evento.slug)}
                className={buttonClassName({ variant: 'ghost', fullWidth: true })}
                data-testid="panel-evento-portada"
              >
                Ver portada del evento
              </Link>
              <AjustesDelEvento slugDelPrimero={primero.slug} nombre={evento.nombre} separable={torneos.every((t) => torneoSinEmpezar(t.status))} />
            </div>
          ),
        }}
      />
    </div>
  )
}
