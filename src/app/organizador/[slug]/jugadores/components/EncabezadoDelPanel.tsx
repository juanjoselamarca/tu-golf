'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { Share2 } from '@/components/icons'
import { ShareButton } from '@/components/share/ShareButton'
import { buttonClassName } from '@/components/ui/button-classes'
import { badgeDelStatusEscrito } from '@/golf/tournament-status'
import { VOLVER_A_MIS_TORNEOS, type VolverDelPanel, TOCA_ABRIR_INSCRIPCIONES } from '@/golf/torneo/entrada-del-evento'
import type { SharePayload } from '@/golf/share/types'
import { useToast } from '@/hooks/useToast'
import { fotoDeLaLamina } from '@/lib/eventos/galeria-de-portada'
import { FONT_SIZE } from '@/lib/font-size'

/** En borrador el ícono sigue a la vista (mismo lugar en todo estado), pero dice por qué todavía no hay link. */
export const TEXTO_SIN_LINK_EN_BORRADOR = 'El link se activa al abrir inscripciones'

interface Props {
  nombre: string
  cancha: string | null
  status: string
  /**
   * Qué comparte el ícono de arriba a la derecha (`buildTorneoDelOrganizadorShare`: inscripción, seguirlo o el
   * resultado, según el estado). null = borrador: el ícono avisa que el link todavía no existe.
   */
  compartir: SharePayload | null
  /** Torneo de un evento de dos formatos (`inscribeElComite`): el chip dice «Armando lista», no «Inscripciones abiertas». */
  inscribeElComite?: boolean
  /** Las pestañas del panel, debajo de los chips. */
  children?: ReactNode
  /** La foto del torneo (`cover_image_url`); sin una, la lámina usa la de la galería. */
  portada?: string | null
  /** Adónde vuelve la flecha de arriba. Por defecto «Mis torneos»; en un evento, su panel (`rutaPanelDelEvento`). */
  volver?: VolverDelPanel
}

/**
 * Encabezado del panel del organizador, dirección «Programa del club» (17-dic-2026), la misma del editor: volver y
 * compartir (en todo estado), la lámina con la foto del torneo, una línea de estado («● Borrador · C.G. Los Leones»)
 * y el nombre; debajo, las pestañas.
 */
export function EncabezadoDelPanel({ nombre, cancha, status, compartir, inscribeElComite = false, children, volver = VOLVER_A_MIS_TORNEOS, portada = null }: Props) {
  const badge = badgeDelStatusEscrito(status, 'organizer', { inscribeElComite })
  const { showInfo } = useToast()
  const icono = (
    <>
      <Share2 aria-hidden="true" style={{ width: 22, height: 22 }} />
      <span className="sr-only">Compartir</span>
    </>
  )
  return (
    <header style={{ maxWidth: 900, margin: '0 auto', padding: '12px 16px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Link
          href={volver.href}
          data-testid="panel-volver"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, color: 'var(--text-2)', fontSize: FONT_SIZE.body, textDecoration: 'none' }}
        >
          <span aria-hidden="true" style={{ fontSize: FONT_SIZE.h2 }}>←</span> {volver.texto}
        </Link>
        {compartir ? (
          <ShareButton payload={compartir} variant="ghost" size="md" className="!px-0 w-12">{icono}</ShareButton>
        ) : (
          <button
            type="button"
            onClick={() => showInfo(TEXTO_SIN_LINK_EN_BORRADOR, TOCA_ABRIR_INSCRIPCIONES)}
            className={`${buttonClassName({ variant: 'ghost', size: 'md' })} !px-0 w-12`}
            style={{ color: 'var(--text-2)' }}
          >
            {icono}
          </button>
        )}
      </div>
      <div style={{ ...laminaStyle, backgroundImage: `url("${fotoDeLaLamina(portada).replace(/"/g, '%22')}")` }} aria-hidden="true" />
      {/* El estado lleva su color en el punto; la palabra y la cancha van en --text-2, como en el editor. */}
      <p style={estadoStyle}>
        <span style={{ ...puntoStyle, background: badge.fg }} aria-hidden="true" />
        <span>{badge.label}</span>
        {cancha && (
          <>
            <span aria-hidden="true">·</span>
            <span>{cancha}</span>
          </>
        )}
      </p>
      <h1 style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', fontSize: FONT_SIZE.h1, fontWeight: 600, lineHeight: 1.15, color: 'var(--text)', margin: '2px 0 16px', overflowWrap: 'anywhere' }}>
        {nombre}
      </h1>
      {children}
    </header>
  )
}

// Lámina: foto de cancha sin texto encima (la excepción del velo es solo de BandaDelEvento).
const laminaStyle: React.CSSProperties = {
  height: 'clamp(104px, 20vw, 180px)',
  borderRadius: 12,
  backgroundColor: 'var(--bg-surface)',
  backgroundSize: 'cover',
  backgroundPosition: 'center 62%',
  margin: '4px 0 12px',
}

const estadoStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 6,
  margin: 0,
  fontSize: FONT_SIZE.caption,
  color: 'var(--text-2)',
}

const puntoStyle: React.CSSProperties = { width: 7, height: 7, borderRadius: '50%', flexShrink: 0 }
