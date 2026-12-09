'use client'

// Menú ⋮ de un torneo que organizas (Mi Golf › Torneos › Organizas): ver, editar, jugadores, scoring (en curso),
// copiar el link y el QR. La fila ya lleva al torneo; el menú son las acciones del organizador. En la última fila abre
// hacia arriba: hacia abajo lo taparían la barra inferior y su botón central (`abreHaciaArriba`, medido al abrir).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import CopyLinkButton from '@/components/CopyLinkButton'
import QRModal from '@/components/QRModal'
import { MoreVertical } from '@/components/icons'
import { rutaDelTorneo } from '@/lib/rutas'
import { abreHaciaArriba, bordeSuperiorDeLaBarraInferior } from '@/lib/ui/menu-desplegable'

interface Props {
  slug: string
  isActive: boolean
  /** Nombre del torneo, para que el lector de pantalla diga de cuál es el menú. */
  nombre?: string
}

const ITEM = { display: 'flex', alignItems: 'center', minHeight: 44, padding: '0 16px', fontSize: 16, color: 'var(--text)', textDecoration: 'none' } as const

export default function TournamentCardMenu({ slug, isActive, nombre }: Props) {
  const [open, setOpen] = useState(false)
  const [arriba, setArriba] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  // Antes de pintar: si hacia abajo no cabe sobre la barra inferior, hacia arriba (sin parpadeo).
  useLayoutEffect(() => {
    if (!open || !boton.current || !menu.current) return
    setArriba(abreHaciaArriba(boton.current.getBoundingClientRect(), menu.current.offsetHeight, bordeSuperiorDeLaBarraInferior()))
  }, [open])

  useEffect(() => {
    if (!open) return
    const fuera = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const s = encodeURIComponent(slug)
  return (
    <div ref={ref} style={{ position: 'relative', flex: 'none' }}>
      <button
        ref={boton}
        type="button"
        onClick={() => { setArriba(false); setOpen(!open) }}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={nombre ? `Más opciones de ${nombre}` : 'Más opciones'}
        style={{
          width: 44, height: 44, marginRight: -12, display: 'grid', placeItems: 'center', border: 'none',
          background: 'transparent', color: 'var(--text-3)', cursor: 'pointer', borderRadius: 12, padding: 0,
        }}
      >
        <MoreVertical aria-hidden size={20} strokeWidth={1.75} />
      </button>

      {open && (
        <div ref={menu} data-testid="menu-torneo" data-hacia={arriba ? 'arriba' : 'abajo'} style={{
          position: 'absolute', right: 0, ...(arriba ? { bottom: 'calc(100% + 4px)' } : { top: 'calc(100% + 4px)' }),
          background: 'var(--bg-surface)', border: '1px solid var(--surface-border-strong)',
          borderRadius: 12, boxShadow: 'var(--shadow-md)', minWidth: 272, zIndex: 20, overflow: 'hidden',
        }}>
          <Link href={rutaDelTorneo(slug)} onClick={() => setOpen(false)} style={{ ...ITEM, fontWeight: 600 }}>Ver torneo</Link>
          <Link href={`/organizador/${s}/editar`} onClick={() => setOpen(false)} style={{ ...ITEM, borderTop: '1px solid var(--surface-border)' }}>Editar</Link>
          <Link href={`/organizador/${s}/jugadores`} onClick={() => setOpen(false)} style={{ ...ITEM, borderTop: '1px solid var(--surface-border)' }}>Jugadores</Link>
          {isActive && (
            <Link href={`/organizador/${s}/scoring`} onClick={() => setOpen(false)} style={{ ...ITEM, borderTop: '1px solid var(--surface-border)', fontWeight: 600 }}>Scoring</Link>
          )}
          <div style={{ borderTop: '1px solid var(--surface-border)', padding: '8px 16px', display: 'flex', gap: 8, whiteSpace: 'nowrap' }}>
            <CopyLinkButton slug={slug} />
            <QRModal slug={slug} />
          </div>
        </div>
      )}
    </div>
  )
}
