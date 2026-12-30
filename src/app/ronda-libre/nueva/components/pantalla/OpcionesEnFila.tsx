'use client'

import type { ReactNode } from 'react'
import { opcionSueltaStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { FONT_SIZE } from '@/lib/font-size'

export interface OpcionEnFila<T extends string> {
  valor: T
  texto: string
  /** Segunda línea, más chica («2 jug.», «con hándicap»). */
  detalle?: string
  /** Se ve, pero tocarla hace `onDeshabilitada` (o nada): «Próximamente», «Pro». */
  deshabilitada?: boolean
  /** Marca a la derecha del texto (la insignia Pro). */
  marca?: ReactNode
}

interface Props<T extends string> {
  /** Id del título del grupo (`aria-labelledby`). */
  tituloId: string
  opciones: ReadonlyArray<OpcionEnFila<T>>
  /** La elegida; un arreglo cuando se eligen varias (los nueves de una cancha de recorridos). */
  valor: T | null | readonly T[]
  onElegir: (valor: T) => void
  onDeshabilitada?: (valor: T) => void
  /** Columnas fijas (las opciones de una fila miden lo mismo). Por defecto, una por opción. */
  columnas?: number
}

/**
 * La fila de opciones de «Nueva ronda» (hoyos, vuelta, juego, hándicap, quién anota): el mismo botón suelto de «Crear
 * torneo» (`opcionSueltaStyle`: 56 px, borde de oro la elegida), con una segunda línea opcional. Todas del mismo
 * ancho en una grilla: a 320 px, «Match play» y «Stroke play» siguen cabiendo en cuatro columnas.
 */
export function OpcionesEnFila<T extends string>({ tituloId, opciones, valor, onElegir, onDeshabilitada, columnas }: Props<T>) {
  return (
    <div
      role="group"
      aria-labelledby={tituloId}
      style={{ display: 'grid', gridTemplateColumns: `repeat(${columnas ?? opciones.length}, minmax(0, 1fr))`, gap: 8 }}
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
              minWidth: 0,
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
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, overflowWrap: 'anywhere' }}>
              {o.texto}
              {o.marca}
            </span>
            {o.detalle && (
              <span style={{ fontSize: FONT_SIZE.caption, fontWeight: 400, color: 'var(--text-2)' }}>{o.detalle}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
