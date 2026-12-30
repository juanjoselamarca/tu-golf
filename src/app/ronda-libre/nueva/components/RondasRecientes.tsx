'use client'

import { formatLabel } from '@/golf/core/rules'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { colores } from './estilos'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  rondas: RondaReciente[]
  onRepetir: (ronda: RondaReciente) => void
}

function fechaCorta(fecha: string): string {
  return new Date(`${fecha}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })
}

/**
 * Atajo del paso 1: repetir una ronda anterior (cancha, tees, hoyos, formato y
 * gente) y saltar directo a revisar a los jugadores. No se muestra si el
 * usuario todavía no tiene rondas.
 */
/**
 * «Sur - Norte · 27 nov · Scramble Gross · 9H · 1 jugador». Cada «·» va pegado (espacio duro) al dato que sigue, y el
 * conteo a su palabra: si la línea se parte, el corte cae antes de un «·» y nunca deja uno colgando ni «1» solo.
 */
function detalleDeLaRonda(r: RondaReciente): string {
  return [
    r.cancha.recorrido,
    fechaCorta(r.fecha),
    formatLabel(r.formato_juego ?? 'stroke_play', r.modo_juego),
    `${r.holes}H`,
    `${r.jugadores.length}\u00a0${r.jugadores.length === 1 ? 'jugador' : 'jugadores'}`,
  ].filter(Boolean).join(' ·\u00a0')
}

/** Cuántas rondas ofrece «Repetir»: el creador lee más para recordar invitados, pero aquí bastan las últimas. */
export const RONDAS_PARA_REPETIR = 3

export function RondasRecientes({ rondas: todas, onRepetir }: Props) {
  const rondas = todas.slice(0, RONDAS_PARA_REPETIR)
  if (rondas.length === 0) return null
  return (
    <div style={{ marginBottom: '20px' }}>
      <div style={{ fontSize: FONT_SIZE.caption, color: colores.texto2, fontWeight: 500, marginBottom: '10px' }}>
        Tus últimas rondas
      </div>

      {rondas.map((r, i) => (
        <button
          key={`${r.fecha}-${r.course_name}-${i}`}
          type="button"
          onClick={() => onRepetir(r)}
          style={{
            display: 'flex', alignItems: 'center', gap: '12px',
            width: '100%', padding: '14px 16px', marginBottom: '8px',
            background: colores.tarjeta, border: `1px solid ${colores.borde}`,
            borderRadius: '12px', cursor: 'pointer', textAlign: 'left',
            transition: 'border-color 0.15s',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{
              fontSize: FONT_SIZE.small, fontWeight: 600, color: colores.texto,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {/* Nombre oficial FedeGolf, nunca recortado («Los Leones» → «C.G. Los Leones»), de la ficha
                  (`canchaDeLaRonda`). Si no cabe, «…»: el recorrido va en la línea de abajo, que sí se parte. */}
              {r.cancha.club}
            </div>
            {/* DESIGN.md §tipografía: piso absoluto 13 px. */}
            <div style={{ fontSize: FONT_SIZE.caption, color: colores.texto2, marginTop: '2px' }}>
              {/* El recorrido primero: es lo que distingue dos rondas del mismo club («Sur - Norte» / «Norte - Este»).
                  `formatLabel` es la fuente canónica. El mapa a mano que
                  había acá sólo conocía tres formatos, así que una ronda de
                  Best Ball reaparecía etiquetada "Stroke". */}
              {detalleDeLaRonda(r)}
            </div>
          </div>
          {/* H18: el card entero ya es el target. Un chevron comunica la
              afordance sin competir por el gesto como hacía "Repetir". */}
          <span aria-hidden="true" style={{ color: colores.oroTexto, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </span>
        </button>
      ))}

      <div style={{ borderBottom: `1px solid ${colores.borde}`, margin: '4px 0 12px' }} />
    </div>
  )
}
