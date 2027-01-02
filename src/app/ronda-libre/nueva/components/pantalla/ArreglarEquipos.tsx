'use client'

import type { CSSProperties } from 'react'
import { campoGrandeStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { FormatoJuego } from '@/golf/core/rules'
import { NOMBRE_EQUIPO_MAX, nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { puedeSumarEquipo } from '@/golf/ronda-libre/plantilla-de-jugadores'
import { nombreOJugadorN } from '@/lib/nombre-de-jugador'
import { destinoParaMover } from '../../hooks/equipos-del-formulario'
import { ID_DEL_CREADOR, type EquipoDeLaRonda, type RivalDelCreador } from '../../hooks/useFormularioDeRonda'
import { botonDeTextoStyle } from './Seccion'
import { FONT_SIZE } from '@/lib/font-size'

export interface PropsDeEquipos {
  formato: FormatoJuego
  equipos: EquipoDeLaRonda[]
  rivales: RivalDelCreador[]
  nombreDelCreador: string
  onAgregarEquipo: () => void
  onQuitarEquipo: (equipoIdx: number) => void
  onRenombrarEquipo: (equipoIdx: number, nombre: string) => void
  onMoverAlEquipo: (id: string) => void
}

/** Cómo se nombra a cada integrante: el creador, los demás por su nombre y, sin nombre, por su número. */
export function nombreDelIntegrante({ rivales, nombreDelCreador }: Pick<PropsDeEquipos, 'rivales' | 'nombreDelCreador'>, id: string): string {
  if (id === ID_DEL_CREADOR) return nombreDelCreador || 'Tú'
  const idx = rivales.findIndex(r => r.id === id)
  return nombreOJugadorN(rivales[idx]?.nombre ?? null, Math.max(idx, 0) + 2)
}

const filaQueParteStyle: CSSProperties = { flexWrap: 'wrap', gap: '0 8px' }
const botonQueParteStyle: CSSProperties = { flex: '0 1 auto', marginLeft: 'auto', whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'right' }

/** Corregir los equipos que se armaron solos: mover a alguien, renombrar, sumar o quitar un equipo rival. Es el contenido de la hoja «Equipos» de las dos pantallas. */
export function ArreglarEquipos({ parteLasFilas = false, ...props }: PropsDeEquipos & {
  /** Con nombres largos, el botón baja a su propia línea en vez de salirse de una pantalla angosta. La clásica no lo pide. */
  parteLasFilas?: boolean
}) {
  const totalJugadores = 1 + props.rivales.length
  const esRival = (id: string) => props.rivales.some(r => r.id === id)
  const nombreDe = (id: string) => nombreDelIntegrante(props, id)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {props.equipos.map((equipo, equipoIdx) => (
        <section key={equipoIdx} aria-label={nombreVisibleDeEquipo(equipo.nombre, equipoIdx)} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="text"
              aria-label={`Nombre del equipo ${equipoIdx + 1}`}
              value={equipo.nombre}
              maxLength={NOMBRE_EQUIPO_MAX}
              onChange={e => props.onRenombrarEquipo(equipoIdx, e.target.value)}
              style={{ ...campoGrandeStyle, flex: 1, fontWeight: 600 }}
            />
            {equipoIdx > 0 && (
              <button type="button" onClick={() => props.onQuitarEquipo(equipoIdx)} style={{ ...botonDeTextoStyle, color: 'var(--error-fg)', fontSize: FONT_SIZE.body }}>
                Quitar
              </button>
            )}
          </div>
          {equipo.miembros.map(id => {
            const movimiento = esRival(id) ? destinoParaMover(props.formato, props.equipos, id) : null
            const texto = movimiento
              ? movimiento.intercambiaCon
                ? `Cambiar con ${nombreDe(movimiento.intercambiaCon)}`
                : `Mover a ${nombreVisibleDeEquipo(props.equipos[movimiento.equipoIdx].nombre, movimiento.equipoIdx)}`
              : null
            return (
              <div key={id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44, ...(parteLasFilas && filaQueParteStyle) }}>
                <span style={{ fontSize: FONT_SIZE.body, color: 'var(--text)', ...(parteLasFilas && { overflowWrap: 'anywhere' }) }}>{nombreDe(id)}</span>
                {texto && (
                  <button type="button" onClick={() => props.onMoverAlEquipo(id)} style={{ ...botonDeTextoStyle, fontSize: FONT_SIZE.body, ...(parteLasFilas && botonQueParteStyle) }}>
                    {texto}
                  </button>
                )}
              </div>
            )
          })}
        </section>
      ))}
      {puedeSumarEquipo(props.formato, props.equipos.length, totalJugadores) && (
        <button type="button" onClick={props.onAgregarEquipo} style={{ ...botonDeTextoStyle, alignSelf: 'flex-start' }}>
          + Agregar equipo rival
        </button>
      )}
    </div>
  )
}
