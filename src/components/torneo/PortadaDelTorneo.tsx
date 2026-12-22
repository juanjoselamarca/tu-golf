'use client'
/* eslint-disable @next/next/no-img-element */

// src/components/torneo/PortadaDelTorneo.tsx
//
// La portada del torneo tal como la ve el jugador: foto recortada a 16:9 con el nombre y la cancha encima.
// FUENTE ÚNICA de ese dibujo: la usan la ficha (`TournamentHeader`) y la vista previa del organizador
// (`CoverUploader`, editar torneo), así lo que el organizador ve al elegir la foto es lo que verá el jugador.
//
// Al tocarla se abre la foto ENTERA en pantalla completa: un afiche vertical con horarios se puede leer
// completo sin que el recorte de la ficha cambie (decisión de Juanjo, 22-dic: «dejarlo como hoy» + ver entera).

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface PortadaDelTorneoProps {
  url: string
  nombre: string
  cancha?: string | null
}

export function PortadaDelTorneo({ url, nombre, cancha }: PortadaDelTorneoProps) {
  const [abierta, setAbierta] = useState(false)
  const disparador = useRef<HTMLButtonElement>(null)
  const cerrar = useCallback(() => {
    setAbierta(false)
    // El foco vuelve a la portada, donde estaba el jugador (WCAG 2.4.3).
    disparador.current?.focus()
  }, [])

  return (
    <>
      <button
        ref={disparador}
        type="button"
        onClick={() => setAbierta(true)}
        aria-label={`Ver la portada de ${nombre} completa`}
        aria-haspopup="dialog"
        style={marcoStyle}
      >
        <img
          src={url}
          alt=""
          width={1600}
          height={900}
          loading="eager"
          style={fotoStyle}
        />
        <div style={degradadoStyle}>
          {/* Decorativo: el <h1> semántico vive en TorneoHeader, debajo. */}
          <div aria-hidden="true" style={nombreStyle}>{nombre}</div>
          {cancha && <div aria-hidden="true" style={canchaStyle}>{cancha}</div>}
        </div>
        {/* Señal de que se amplía: sin ella nadie sabe que la foto se puede ver entera. */}
        <span aria-hidden="true" style={iconoAmpliarStyle}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        </span>
      </button>
      {abierta && <PortadaCompleta url={url} nombre={nombre} onCerrar={cerrar} />}
    </>
  )
}

function PortadaCompleta({ url, nombre, onCerrar }: { url: string; nombre: string; onCerrar: () => void }) {
  const botonCerrar = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    botonCerrar.current?.focus()
    const alTeclado = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onCerrar()
      // Un solo control enfocable: el foco no sale del diálogo.
      if (ev.key === 'Tab') { ev.preventDefault(); botonCerrar.current?.focus() }
    }
    document.addEventListener('keydown', alTeclado)
    const overflowAntes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alTeclado)
      document.body.style.overflow = overflowAntes
    }
  }, [onCerrar])

  // Portal al body: un ancestro con transform dejaría el `position: fixed` atrapado en su caja.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Portada de ${nombre}`} onClick={onCerrar} style={fondoStyle}>
      <img src={url} alt={`Portada de ${nombre}`} style={fotoCompletaStyle} />
      <button
        ref={botonCerrar}
        type="button"
        onClick={(ev) => { ev.stopPropagation(); onCerrar() }}
        aria-label="Cerrar"
        style={cerrarStyle}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true" style={{ display: 'block' }}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>,
    document.body,
  )
}

const marcoStyle: React.CSSProperties = {
  appearance: 'none',
  border: 0,
  padding: 0,
  font: 'inherit',
  textAlign: 'left',
  cursor: 'zoom-in',
  display: 'block',
  width: '100%',
  position: 'relative',
  borderRadius: '16px',
  overflow: 'hidden',
  marginBottom: '16px',
  background: 'var(--surface-soft)',
}

const fotoStyle: React.CSSProperties = {
  width: '100%',
  height: 'auto',
  aspectRatio: '16 / 9',
  objectFit: 'cover',
  display: 'block',
}

const degradadoStyle: React.CSSProperties = {
  position: 'absolute',
  bottom: 0,
  left: 0,
  right: 0,
  padding: '40px 24px 20px',
  background: 'linear-gradient(to top, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.3) 60%, transparent 100%)',
}

const nombreStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--font-playfair, Georgia, serif)',
  fontSize: '28px',
  lineHeight: 1.15,
  fontWeight: 700,
  color: 'var(--ivory)',
  letterSpacing: '-0.01em',
  textShadow: '0 1px 4px rgba(0,0,0,0.3)',
}

const canchaStyle: React.CSSProperties = {
  marginTop: '6px',
  fontSize: '14px',
  color: 'rgba(255,255,255,0.8)',
  fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
}

const iconoAmpliarStyle: React.CSSProperties = {
  position: 'absolute',
  top: '10px',
  right: '10px',
  width: '32px',
  height: '32px',
  borderRadius: '999px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#fff',
  background: 'rgba(0,0,0,0.55)',
}

const fondoStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1000,
  background: 'rgba(0,0,0,0.92)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '56px 12px 12px',
  cursor: 'zoom-out',
}

const fotoCompletaStyle: React.CSSProperties = {
  maxWidth: '100%',
  maxHeight: '100%',
  objectFit: 'contain',
  display: 'block',
}

const cerrarStyle: React.CSSProperties = {
  position: 'absolute',
  top: '8px',
  right: '8px',
  width: '44px',
  height: '44px',
  borderRadius: '999px',
  border: '1px solid rgba(255,255,255,0.35)',
  background: 'rgba(0,0,0,0.6)',
  color: '#fff',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
}
