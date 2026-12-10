// La banda de foto del evento: la foto que eligió o subió el organizador (`fotoDelEvento`) o, sin ella, una foto real de
// cancha de la marca (DESIGN.md §10b: foto real de cancha, nunca un ícono ni una imagen generada). Una sola pieza para la
// portada (/evento/[slug]), el panel del organizador (la misma portada) y la cabecera del en vivo de sus torneos.
// Variante B (Juanjo 10-dic): la foto a todo el ancho y limpia; el velo vive SOLO detrás del bloque de texto (su alto
// más 40 px de entrada; crece con un nombre largo). Excepción documentada a «sin degradados», DESIGN.md §13.
// Superficie de marca (P1): siempre oscura en claro y en oscuro; el texto encima va en blanco fijo, nunca en un token.
// Si ninguna foto carga (sin red en la primera visita), queda navy #070d18 y el texto blanco se lee igual.

import type { CSSProperties, ReactNode } from 'react'

/** La foto de cancha de la marca, cuando el organizador no eligió una. */
export const FOTO_DE_CANCHA = '/home/hero-2.webp' // la repite `.banda-del-evento-foto::before` en globals.css

/**
 * Sombra del título sobre la foto: con una foto clara y un nombre largo (dos líneas, la primera arriba, donde el velo es
 * más liviano), el blanco no se pierde. Para el h1 de la portada y de la cabecera del en vivo.
 */
export const SOMBRA_DEL_TITULO = '0 1px 3px rgba(7,13,24,.7)'

/** Alto del tramo transparente del velo, encima del texto (la foto «se funde» en el velo). */
export const ENTRADA_DEL_VELO_PX = 40

/**
 * Velo SOLO detrás del texto: transparente arriba, .72 a los 40 px y .92 abajo. Medido con toda la galería: el blanco
 * queda ≥7:1 en el peor píxel (contraste-medido-v2, 10-dic).
 */
export const VELO_DEL_TEXTO = `linear-gradient(180deg, rgba(7,13,24,0) 0, rgba(7,13,24,0.72) ${ENTRADA_DEL_VELO_PX}px, rgba(7,13,24,0.92) 100%)`

/** Texto secundario sobre la foto (fecha · club): gris muy claro fijo, AA sobre el velo. */
export const TEXTO_2_SOBRE_LA_FOTO = '#E4E7EC'

/** Pastilla o botón sobre la foto (cámara, volver, «En vivo»): navy propio para leerse sobre cualquier foto, 44 px. */
export const FONDO_SOBRE_LA_FOTO = 'rgba(7,13,24,0.78)'

/** Botón cuadrado de 44 px sobre la banda (volver, compartir): el mismo en el en vivo y en el panel del evento. */
export const BOTON_DE_LA_BANDA = {
  flex: 'none', width: '44px', height: '44px', borderRadius: '12px', display: 'inline-flex', alignItems: 'center',
  justifyContent: 'center', background: FONDO_SOBRE_LA_FOTO, border: '1px solid rgba(255,255,255,0.24)',
  color: '#ffffff', cursor: 'pointer', textDecoration: 'none',
} as const

/** Franja de arriba que se reserva para los botones sobre la foto (12 de margen + 44 de botón + 8): un nombre de tres
 *  líneas empuja la banda hacia abajo en vez de quedar debajo de volver / compartir. */
export const RESERVA_DE_LOS_BOTONES_PX = 64

export function BandaDelEvento({ foto, minHeight, style, children, sobreLaFoto, testId }: {
  foto: string | null | undefined
  minHeight: number
  style?: CSSProperties
  /** El bloque de texto (nombre, fecha · club): va abajo, sobre el velo. */
  children: ReactNode
  /** Lo que va arriba sobre la foto limpia (volver, compartir, cámara, «En vivo»): posicionado por quien lo pone. */
  sobreLaFoto?: ReactNode
  testId?: string
}) {
  const src = foto?.trim() || FOTO_DE_CANCHA
  return (
    <header
      data-testid={testId}
      style={{
        position: 'relative', overflow: 'hidden', minHeight: `${minHeight}px`, color: '#ffffff',
        paddingTop: sobreLaFoto ? `${RESERVA_DE_LOS_BOTONES_PX}px` : undefined, boxSizing: 'border-box',
        display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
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
      {sobreLaFoto}
      <div
        data-testid="banda-del-evento-velo"
        style={{ position: 'relative', background: VELO_DEL_TEXTO, padding: `${ENTRADA_DEL_VELO_PX}px 16px 16px`, minWidth: 0 }}
      >
        {children}
      </div>
    </header>
  )
}
