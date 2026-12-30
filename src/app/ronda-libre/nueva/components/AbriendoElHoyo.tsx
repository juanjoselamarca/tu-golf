'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * Lo que se ve mientras «Ir al hoyo N» abre el anotador. La ronda ya está creada: con mala señal el anotador puede
 * tardar o no cargar, y la pantalla en blanco no decía nada. El botón es el respaldo si la navegación no avanza.
 * El aviso toma el foco al montarse: el botón que se tocó ya no existe, y así el lector de pantalla lo lee.
 */
export function AbriendoElHoyo({ hoyo, destino }: { hoyo: number; destino: string }) {
  const avisoRef = useRef<HTMLDivElement>(null)
  useEffect(() => { avisoRef.current?.focus({ preventScroll: true }) }, [])
  return (
    <div style={{
      minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 20, padding: '0 24px', textAlign: 'center',
    }}>
      <div ref={avisoRef} tabIndex={-1} role="status" style={{ display: 'flex', flexDirection: 'column', gap: 6, outline: 'none' }}>
        <span style={{ fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>Ronda creada</span>
        <span style={{ fontSize: FONT_SIZE.body, color: 'var(--text-2)' }}>Abriendo el hoyo {hoyo}…</span>
      </div>
      <Link
        href={destino}
        replace
        style={{
          ...botonDeOroStyle(true, false), maxWidth: 360, display: 'inline-flex', alignItems: 'center',
          justifyContent: 'center', textDecoration: 'none',
        }}
      >
        Ir al hoyo {hoyo}
      </Link>
    </div>
  )
}
