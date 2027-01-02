'use client'

import Link from 'next/link'
import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { FONT_SIZE } from '@/lib/font-size'
import { planesUrl } from '@/lib/planes-url'
import { botonDeTextoStyle } from '../pantalla/Seccion'
import { tituloDeHojaStyle } from './estilos-de-hoja'

/**
 * Tocar un Neto que pide plan Pro. Antes el toque salía derecho a los planes y se perdía lo armado: ahora seguir en Gross
 * es lo primero, y a los planes se va a propósito (con «Volver» a esta pantalla).
 */
export function HojaDelPlan({ abierta, onCerrar, formato }: { abierta: boolean; onCerrar: () => void; formato: string }) {
  return (
    <BottomSheet abierto={abierta} onCerrar={onCerrar} etiqueta={`Neto de ${formato}`}>
      <h2 style={tituloDeHojaStyle}>Neto de {formato}</h2>
      <p style={{ margin: '0 0 20px', fontSize: FONT_SIZE.body, lineHeight: 1.45, color: 'var(--text-2)' }}>
        El modo Neto de este formato es del plan Pro. En Gross se juega con cualquier plan.
      </p>
      <button type="button" onClick={onCerrar} style={botonDeOroStyle(true, false)}>Seguir en Gross</button>
      <Link
        href={planesUrl(typeof window === 'undefined' ? null : `${window.location.pathname}${window.location.search}`)}
        style={{ ...botonDeTextoStyle, display: 'grid', placeItems: 'center', marginTop: 8, textDecoration: 'none' }}
      >
        Ver planes
      </Link>
    </BottomSheet>
  )
}
