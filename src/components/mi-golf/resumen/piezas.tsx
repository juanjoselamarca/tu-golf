// Piezas chicas compartidas por los bloques del Resumen de Mi Golf (escala DESIGN.md §4:
// 40/24/18/16/14/13; espaciado 4/8/12/16/24/32; radios 12 botón · 16 tarjeta).
import type { CSSProperties, ComponentType } from 'react'
import { AlertTriangle, ChevronRight } from '@/components/icons'
import Image from 'next/image'
import type { ClubVM } from '@/lib/mi-golf/vm-comun'

export const H2: CSSProperties = { fontSize: 18, fontWeight: 600, color: 'var(--text)', margin: 0 }
export const SECUNDARIO: CSSProperties = { fontSize: 14, color: 'var(--text-2)' }
export const SECCION: CSSProperties = { marginTop: 32 }

/** Tarjeta: borde 1 px, sin sombra (§13). */
export const TARJETA: CSSProperties = {
  background: 'var(--bg-surface)', border: '1px solid var(--surface-border-strong)', borderRadius: 16, overflow: 'hidden',
}

/** Botón primario de 44 px+ (oro con texto oscuro en los dos temas). */
export const BOTON_PRIMARIO: CSSProperties = {
  display: 'grid', placeItems: 'center', minHeight: 44, padding: '0 16px', borderRadius: 12,
  background: 'var(--brand)', color: '#1a1d24', fontSize: 16, fontWeight: 600, textDecoration: 'none', border: 'none',
}

/** Enlace de texto en oro (como texto, siempre `--brand-on-bg`) con área de toque de 44 px. */
export const ENLACE: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 44, color: 'var(--brand-on-bg)',
  fontSize: 14, fontWeight: 600, textDecoration: 'none', background: 'none', border: 'none', padding: 0, cursor: 'pointer',
}

/** Iniciales del club en un círculo (`monogramaDelClub`); el nombre oficial va al lado. */
/** El club en un círculo de 40 px: su logo (`logoDelClub`) o, si no tiene, su monograma. */
export function EscudoDelClub({ club }: { club: Pick<ClubVM, 'monograma' | 'logo'> }) {
  if (club.logo) {
    return (
      <Image src={club.logo} alt="" aria-hidden width={40} height={40} data-testid="mg-escudo-logo" style={{
        flex: 'none', borderRadius: '50%', border: '1px solid var(--surface-border-strong)', objectFit: 'cover',
      }} />
    )
  }
  return (
    <span aria-hidden data-testid="mg-escudo-monograma" style={{
      width: 40, height: 40, flex: 'none', display: 'grid', placeItems: 'center', borderRadius: '50%',
      border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)',
      color: 'var(--text-2)', fontSize: 14, fontWeight: 600,
    }}>{club.monograma}</span>
  )
}

export function Chevron() {
  return <ChevronRight aria-hidden size={20} strokeWidth={1.75} style={{ color: 'var(--text-3)', flex: 'none' }} />
}

/** Texto de un bloque que no cargó: la sección ya dice qué es; el arreglo es el único «Reintentar» de la pestaña. */
export const TEXTO_NO_CARGO = 'No cargó'

type Icono = ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean; style?: CSSProperties }>

/**
 * Un problema dicho como ícono estándar + dos o tres palabras (regla de Juanjo 9-dic: nada de párrafos, franjas
 * ni banners). Gris secundario (`--text-2`, AA en los dos temas); el ícono es decorativo, el texto lo dice.
 * Sin `role="status"`: llega con la página (no es un cambio que anunciar) y varios a la vez serían varias regiones
 * vivas; lo único que se anuncia es la recarga de «Reintentar».
 */
export function AvisoCorto({ texto, icono: I = AlertTriangle }: { texto: string; icono?: Icono }) {
  return (
    <span style={{ ...SECUNDARIO, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <I aria-hidden size={16} strokeWidth={1.75} style={{ flex: 'none' }} />
      {texto}
    </span>
  )
}

/** Un bloque que no se pudo cargar: ícono + «No cargó», sin tumbar el resto del Resumen. */
export function BloqueError({ texto = TEXTO_NO_CARGO }: { texto?: string }) {
  return <div style={{ marginTop: 12 }}><AvisoCorto texto={texto} /></div>
}
