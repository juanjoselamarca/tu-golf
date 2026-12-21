'use client'

// Menú ⋮ de un torneo que organizas (Mi Golf › Torneos › Organizas): ver, editar, jugadores, scoring (en curso),
// copiar el link público y el QR. La fila ya lleva al torneo; el menú son las acciones del organizador. En la última fila abre
// hacia arriba: hacia abajo lo taparían la barra inferior y su botón central (`abreHaciaArriba`, medido al abrir).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { ComponentType } from 'react'
import QRModal from '@/components/QRModal'
import { Check, ClipboardList, Eye, LinkIcon, MoreVertical, Pencil, QrCode, Users } from '@/components/icons'
import { copyToClipboard } from '@/lib/clipboard'
import { rutaDelTorneo } from '@/lib/rutas'
import { SITE_URL } from '@/lib/site-url'
import { abreHaciaArriba, bordeSuperiorDeLaBarraInferior } from '@/lib/ui/menu-desplegable'

interface Props {
  slug: string
  isActive: boolean
  /** Nombre del torneo, para que el lector de pantalla diga de cuál es el menú. */
  nombre?: string
}

// Menú contextual al estilo de los nativos de iOS/Android: un solo ancho, todas las filas iguales (48 px, columna de ícono
// de 20 px, texto 16 regular). Los grupos (ver · organizar · compartir) se separan con un divisor; dentro, nada.
// DESIGN §13: lo que flota lleva sombra y no borde; sin oro, sin pesos distintos por fila.
const FILA = {
  display: 'grid', gridTemplateColumns: '20px 1fr', alignItems: 'center', columnGap: 12, width: '100%', minHeight: 48,
  padding: '0 16px', fontSize: 16, lineHeight: '20px', fontWeight: 400, color: 'var(--text)', textDecoration: 'none',
  background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
} as const
const DIVISOR = { height: 1, margin: '4px 0', background: 'var(--surface-border)' } as const

function Icono({ de: I }: { de: ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }> }) {
  return <span style={{ display: 'grid', placeItems: 'center', color: 'var(--text-2)' }}><I aria-hidden size={20} strokeWidth={1.75} /></span>
}

export default function TournamentCardMenu({ slug, isActive, nombre }: Props) {
  const [open, setOpen] = useState(false)
  const [arriba, setArriba] = useState(false)
  const [qr, setQr] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  // El aviso «Link copiado» cierra el menú a los 1,2 s: si se vuelve a abrir antes, ese temporizador no lo cierra.
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelarTemporizador = () => { if (temporizador.current) clearTimeout(temporizador.current); temporizador.current = null }
  useEffect(() => cancelarTemporizador, [])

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
  const cerrar = () => setOpen(false)
  const copiar = async () => {
    // El link público del torneo (el mismo del QR): se copia para compartir, así que quien lo abre
    // entra a la portada pública; si ya tiene sesión y juega, esa misma página le muestra lo suyo.
    if (await copyToClipboard(`${SITE_URL}${rutaDelTorneo(slug)}`)) {
      setCopiado(true)
      cancelarTemporizador()
      temporizador.current = setTimeout(() => { temporizador.current = null; setCopiado(false); setOpen(false) }, 1200)
    }
  }
  return (
    <div ref={ref} style={{ position: 'relative', flex: 'none' }}>
      <button
        ref={boton}
        type="button"
        onClick={() => { cancelarTemporizador(); setArriba(false); setCopiado(false); setOpen(!open) }}
        aria-expanded={open}
        aria-label={nombre ? `Más opciones de ${nombre}` : 'Más opciones'}
        style={{
          width: 44, height: 44, marginRight: -12, display: 'grid', placeItems: 'center', border: 'none',
          background: 'transparent', color: 'var(--text-3)', cursor: 'pointer', borderRadius: 12, padding: 0,
        }}
      >
        <MoreVertical aria-hidden size={20} strokeWidth={1.75} />
      </button>

      {open && (
        <div ref={menu} data-testid="menu-torneo"
          data-hacia={arriba ? 'arriba' : 'abajo'} className="menu-flotante" style={{
            position: 'absolute', right: 0, ...(arriba ? { bottom: 'calc(100% + 4px)' } : { top: 'calc(100% + 4px)' }),
            width: 248, padding: '4px 0', borderRadius: 12,
            zIndex: 20, overflow: 'hidden',
          }}>
          <Link href={rutaDelTorneo(slug)} onClick={cerrar} className="menu-flotante-fila" style={FILA}><Icono de={Eye} />Ver torneo</Link>
          <div aria-hidden style={DIVISOR} />
          <Link href={`/organizador/${s}/editar`} onClick={cerrar} className="menu-flotante-fila" style={FILA}><Icono de={Pencil} />Editar</Link>
          <Link href={`/organizador/${s}/jugadores`} onClick={cerrar} className="menu-flotante-fila" style={FILA}><Icono de={Users} />Jugadores</Link>
          {isActive && (
            <Link href={`/organizador/${s}/scoring`} onClick={cerrar} className="menu-flotante-fila" style={FILA}><Icono de={ClipboardList} />Scoring</Link>
          )}
          <div aria-hidden style={DIVISOR} />
          <button type="button" onClick={copiar} className="menu-flotante-fila" style={FILA} aria-live="polite">
            <Icono de={copiado ? Check : LinkIcon} />{copiado ? 'Link copiado' : 'Copiar link'}
          </button>
          <button type="button" onClick={() => { setOpen(false); setQr(true) }} className="menu-flotante-fila" style={FILA}>
            <Icono de={QrCode} />Ver QR
          </button>
        </div>
      )}
      <QRModal slug={slug} open={qr} onClose={() => setQr(false)} />
    </div>
  )
}
