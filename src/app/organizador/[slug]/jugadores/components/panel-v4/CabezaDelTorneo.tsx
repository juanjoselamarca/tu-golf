'use client'

import { clubVM, COLOR_MONOGRAMA_SOBRE_BLANCO } from '@/lib/mi-golf/vm-comun'
import { fechaCorta } from '@/lib/fecha-chile'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  nombre: string
  /** El nombre de la cancha del torneo (`courses.nombre` o `course_name`). */
  cancha: string | null
  /** `date_start` (AAAA-MM-DD). */
  fecha: string | null
}

/**
 * Cabeza del panel v4 (pantallas 4, 8 y 10): el logo del club, el nombre del torneo en el serif de títulos (el único h1
 * de la pantalla) y «C.G. Los Leones · sáb 12 dic», con el nombre oficial del club (FedeGolf).
 */
export function CabezaDelTorneo({ nombre, cancha, fecha }: Props) {
  const club = cancha ? clubVM(cancha) : null
  const linea = [club?.nombre, fechaCorta(fecha)].filter(Boolean).join(' · ')
  return (
    <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 0 0' }}>
      {club && (
        <span aria-hidden="true" style={LOGO}>
          {club.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo local de 48 px (public/clubes), sin optimizar
            <img src={club.logo} alt="" width={40} height={40} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          ) : (
            <span style={{ fontSize: FONT_SIZE.body, fontWeight: 700, color: COLOR_MONOGRAMA_SOBRE_BLANCO }}>{club.monograma}</span>
          )}
        </span>
      )}
      <div style={{ minWidth: 0 }}>
        <h1 style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', fontSize: FONT_SIZE.h1, fontWeight: 600, lineHeight: 1.15, color: 'var(--text)', margin: 0, overflowWrap: 'anywhere' }}>
          {nombre}
        </h1>
        {linea && <p style={{ margin: '2px 0 0', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{linea}</p>}
      </div>
    </header>
  )
}

const LOGO = {
  width: 48, height: 48, flex: 'none', borderRadius: 8, background: '#ffffff', border: '1px solid var(--border)',
  padding: 3, boxSizing: 'border-box', display: 'grid', placeItems: 'center', overflow: 'hidden',
} as const
