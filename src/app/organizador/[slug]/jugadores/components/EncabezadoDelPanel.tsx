'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { Flag, Share2 } from '@/components/icons'
import { ShareButton } from '@/components/share/ShareButton'
import { buttonClassName } from '@/components/ui/button-classes'
import { badgeDelStatusEscrito } from '@/golf/tournament-status'
import type { SharePayload } from '@/golf/share/types'
import { useToast } from '@/hooks/useToast'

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
  /** Adónde vuelve la flecha de arriba. Por defecto «Mis torneos»; en un evento, su panel (`rutaPanelDelEvento`). */
  volver?: { href: string; texto: string }
}

const VOLVER_A_MIS_TORNEOS = { href: '/organizador', texto: 'Mis torneos' }

/**
 * Encabezado del panel del organizador (diseño v26): volver a «Mis torneos» y compartir (en todo estado), el nombre
 * del torneo, la cancha y el estado como chips, y debajo las pestañas.
 */
export function EncabezadoDelPanel({ nombre, cancha, status, compartir, inscribeElComite = false, children, volver = VOLVER_A_MIS_TORNEOS }: Props) {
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
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, color: 'var(--text-2)', fontSize: 15, textDecoration: 'none' }}
        >
          <span aria-hidden="true" style={{ fontSize: 18 }}>←</span> {volver.texto}
        </Link>
        {compartir ? (
          <ShareButton payload={compartir} variant="ghost" size="md" className="!px-0 w-12">{icono}</ShareButton>
        ) : (
          <button
            type="button"
            onClick={() => showInfo(TEXTO_SIN_LINK_EN_BORRADOR, 'Toca «Abrir inscripciones» abajo.')}
            className={`${buttonClassName({ variant: 'ghost', size: 'md' })} !px-0 w-12`}
            style={{ color: 'var(--text-2)' }}
          >
            {icono}
          </button>
        )}
      </div>
      <h1 style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', fontSize: 30, lineHeight: 1.15, color: 'var(--text)', margin: '4px 0 12px' }}>
        {nombre}
      </h1>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {cancha && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--gold-soft)', color: 'var(--text)', border: '1px solid var(--border-md)', padding: '5px 12px', borderRadius: 10, fontSize: 13 }}>
            <Flag size={14} aria-hidden="true" style={{ color: 'var(--brand-on-bg)' }} />{cancha}
          </span>
        )}
        <span style={{ background: badge.bg, color: badge.fg, padding: '5px 12px', borderRadius: 999, fontSize: 13, fontWeight: 600 }}>
          {badge.label}
        </span>
      </div>
      {children}
    </header>
  )
}
