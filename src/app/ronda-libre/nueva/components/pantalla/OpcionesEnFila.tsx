'use client'

import type { CSSProperties, ReactNode } from 'react'
import { TEXTO_SOBRE_ORO, opcionSueltaStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { FONT_SIZE } from '@/lib/font-size'

export interface OpcionEnFila<T extends string> {
  valor: T
  texto: string
  /** Segunda línea, más chica («2 jugadores», «con hándicap»). */
  detalle?: string
  /** Se ve, pero tocarla hace `onDeshabilitada` (o nada): «Próximamente», «Pro». */
  deshabilitada?: boolean
  /** Marca a la derecha del texto (la insignia Pro). */
  marca?: ReactNode
  /** Píldora de oro sobre la esquina: el orden de un nueve («1°»), «Plan Pro». */
  insignia?: string
}

const GAP = 8

const insigniaStyle: CSSProperties = {
  position: 'absolute', top: -10, right: -6, minWidth: 26, height: 22, padding: '0 7px', borderRadius: 11,
  display: 'grid', placeItems: 'center', whiteSpace: 'nowrap', background: 'var(--brand-gold)', color: TEXTO_SOBRE_ORO,
  border: '2px solid var(--bg)', fontSize: FONT_SIZE.caption, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums',
}

interface Props<T extends string> {
  /** Id del título del grupo (`aria-labelledby`). */
  tituloId: string
  opciones: ReadonlyArray<OpcionEnFila<T>>
  /** La elegida; un arreglo cuando se eligen varias (los nueves de una cancha de recorridos). */
  valor: T | null | readonly T[]
  onElegir: (valor: T) => void
  onDeshabilitada?: (valor: T) => void
  /** Cuántas por línea si caben; en una pantalla angosta bajan antes que salirse del borde. Sin esto, todas en una. */
  columnas?: number
  /** 48 px de alto en vez de 56: el paso 1 de dos pasos entra completo en la pantalla. */
  compacta?: boolean
}

/**
 * La fila de opciones de «Nueva ronda» (hoyos, vuelta, juego, hándicap, quién anota): el mismo botón suelto de «Crear
 * torneo» (`opcionSueltaStyle`: 56 px, borde de oro la elegida), con una segunda línea opcional. Se reparten el ancho,
 * pero ninguna baja de su palabra más larga (DESIGN.md §14): en un celular de 360 px «Scramble» no cabía en un cuarto
 * de la fila y se partía en «Scrambl / e» (reporte del 30-dic). La que no cabe pasa a la línea siguiente.
 */
export function OpcionesEnFila<T extends string>({ tituloId, opciones, valor, onElegir, onDeshabilitada, columnas, compacta }: Props<T>) {
  // `maxWidth`: la última línea incompleta conserva las columnas (el `min-content` del botón le gana si no cabe).
  const ancho = columnas ? `calc((100% - ${GAP * (columnas - 1)}px) / ${columnas})` : null
  return (
    <div
      role="group"
      aria-labelledby={tituloId}
      style={{ display: 'flex', flexWrap: 'wrap', gap: GAP }}
    >
      {opciones.map(o => {
        const elegida = !o.deshabilitada && (Array.isArray(valor) ? valor.includes(o.valor) : o.valor === valor)
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={o.deshabilitada ? undefined : elegida}
            aria-disabled={o.deshabilitada || undefined}
            onClick={() => (o.deshabilitada ? onDeshabilitada?.(o.valor) : onElegir(o.valor))}
            style={{
              ...opcionSueltaStyle(elegida, o.deshabilitada),
              ...(compacta ? { minHeight: 48 } : {}),
              ...(o.insignia ? { position: 'relative' } : {}),
              ...(ancho ? { flex: `1 1 ${ancho}`, maxWidth: ancho } : {}),
              padding: '6px 4px',
              fontSize: FONT_SIZE.body,
              lineHeight: 1.2,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              cursor: o.deshabilitada && !onDeshabilitada ? 'default' : 'pointer',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {o.texto}
              {o.marca}
            </span>
            {o.detalle && (
              <span style={{ fontSize: FONT_SIZE.caption, fontWeight: 400, color: 'var(--text-2)' }}>{o.detalle}</span>
            )}
            {o.insignia && <span style={insigniaStyle}>{o.insignia}</span>}
          </button>
        )
      })}
    </div>
  )
}
