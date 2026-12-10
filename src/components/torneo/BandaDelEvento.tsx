// La banda de foto del evento: la foto que subió el organizador (`fotoDelEvento`) o, sin ella, una foto real de cancha de
// la marca (DESIGN.md §10b: foto real de cancha, nunca un ícono ni una imagen generada). Una sola pieza para la portada
// (/evento/[slug]) y la cabecera del en vivo de sus torneos: el mismo evento se ve igual en las dos (Juanjo 10-dic:
// «me molesta la portada full IA, ícono de bandera en círculo + fondo negro»).
// Superficie de marca (P1): siempre oscura en claro y en oscuro; el texto encima va en blanco fijo, nunca en un token.

import type { CSSProperties, ReactNode } from 'react'

/** La foto de cancha de la marca, cuando el organizador no subió una. */
export const FOTO_DE_CANCHA = '/home/hero-2.webp' // la repite `.banda-del-evento-foto::before` en globals.css

/**
 * Sombra del título sobre la foto: con una foto clara y un nombre largo (dos líneas, la primera arriba, donde el velo es
 * más liviano), el blanco no se pierde. Para el h1 de la portada y de la cabecera del en vivo.
 */
export const SOMBRA_DEL_TITULO = '0 1px 3px rgba(7,13,24,.7)'

/** Velo de abajo hacia arriba: el texto blanco queda ≥4.5:1 sobre cualquier foto (abajo 0.92 de navy). */
const VELO = 'linear-gradient(180deg, rgba(7,13,24,0.25) 0%, rgba(7,13,24,0.6) 50%, rgba(7,13,24,0.92) 100%)'

export function BandaDelEvento({ foto, minHeight, style, children, testId }: {
  foto: string | null | undefined
  minHeight: number
  style?: CSSProperties
  children: ReactNode
  testId?: string
}) {
  const src = foto?.trim() || FOTO_DE_CANCHA
  return (
    <header
      data-testid={testId}
      style={{
        position: 'relative', overflow: 'hidden', minHeight: `${minHeight}px`, color: '#ffffff',
        // Debajo de la foto del organizador, la de cancha de la marca: si la suya no carga, la banda nunca queda navy lisa
        // (sin JS ni onError). FOTO_DE_CANCHA es una constante nuestra, no una URL que escribe el organizador.
        backgroundColor: '#070d18', backgroundImage: `url(${FOTO_DE_CANCHA})`, backgroundSize: 'cover', backgroundPosition: 'center',
        ...style,
      }}
    >
      {/* La del organizador va en <img> y no en `background-image: url(...)`: su URL no se arma dentro de CSS. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- foto externa del organizador, sin dominio fijo */}
      <img
        src={src}
        alt=""
        aria-hidden
        data-testid="banda-del-evento-foto"
        className="banda-del-evento-foto"
        loading="eager"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
      <span aria-hidden style={{ position: 'absolute', inset: 0, background: VELO }} />
      <div style={{ position: 'relative', minHeight: `${minHeight}px`, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
        {children}
      </div>
    </header>
  )
}
