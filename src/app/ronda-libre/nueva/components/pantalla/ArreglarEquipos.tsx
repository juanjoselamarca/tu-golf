'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { campoGrandeStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { FormatoJuego } from '@/golf/core/rules'
import { ArrowDown, ArrowUp, Lock } from '@/components/icons'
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

const enUnaLineaStyle: CSSProperties = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
/** La columna de la derecha: el botón de mover; el candado de quien crea la ronda, que no se cambia de equipo; o el mismo espacio. */
const columnaStyle: CSSProperties = { flex: 'none', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }
/** Cuánto quedan realzadas las filas que cambiaron. */
const MS_DEL_REALCE = 1600

/** Corregir los equipos que se armaron solos: mover a alguien, renombrar, sumar o quitar un equipo rival. Es el contenido de la hoja «Equipos» de las dos pantallas. */
export function ArreglarEquipos({ enColumnas = false, ...props }: PropsDeEquipos & {
  /**
   * Dos columnas parejas: el nombre en una línea y mover como flecha hacia el otro equipo, con la frase para el lector de
   * pantalla. Al mover, se realzan las filas que cambiaron y el lector oye el resultado. «Quitar» no va junto al nombre del
   * equipo: lo pone quien muestra la hoja, con las demás acciones. La clásica no lo pide.
   */
  enColumnas?: boolean
}) {
  const totalJugadores = 1 + props.rivales.length
  const esRival = (id: string) => props.rivales.some(r => r.id === id)
  const nombreDe = (id: string) => nombreDelIntegrante(props, id)
  const [cambio, setCambio] = useState<{ ids: readonly string[]; texto: string } | null>(null)
  useEffect(() => {
    if (!cambio?.ids.length) return
    const t = setTimeout(() => setCambio({ ids: [], texto: cambio.texto }), MS_DEL_REALCE)
    return () => clearTimeout(t)
  }, [cambio])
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
            {equipoIdx > 0 && !enColumnas && (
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
            const mover = () => {
              props.onMoverAlEquipo(id)
              if (!enColumnas || !movimiento) return
              const otro = movimiento.intercambiaCon
              setCambio({
                ids: otro ? [id, otro] : [id],
                texto: otro
                  ? `${nombreDe(id)} y ${nombreDe(otro)} cambiaron de equipo`
                  : `${nombreDe(id)} pasó a ${nombreVisibleDeEquipo(props.equipos[movimiento.equipoIdx].nombre, movimiento.equipoIdx)}`,
              })
            }
            const Flecha = movimiento && movimiento.equipoIdx > equipoIdx ? ArrowDown : ArrowUp
            const realzada = !!cambio?.ids.includes(id)
            return (
              <div
                key={id}
                {...(enColumnas && { className: 'fila-que-cambia', 'data-cambio': realzada || undefined })}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 }}
              >
                <span style={{ fontSize: FONT_SIZE.body, color: 'var(--text)', ...(enColumnas && enUnaLineaStyle) }}>{nombreDe(id)}</span>
                {texto && (
                  <button
                    type="button"
                    aria-label={enColumnas ? `${nombreDe(id)}: ${texto}` : undefined}
                    onClick={mover}
                    style={enColumnas
                      ? { ...botonDeTextoStyle, ...columnaStyle, padding: 0 }
                      : { ...botonDeTextoStyle, fontSize: FONT_SIZE.body }}
                  >
                    {enColumnas ? <Flecha size={24} strokeWidth={1.75} aria-hidden="true" /> : texto}
                  </button>
                )}
                {!texto && enColumnas && (id === ID_DEL_CREADOR && props.equipos.length > 1 ? (
                  <span role="img" aria-label="Fijo en este equipo" style={{ ...columnaStyle, color: 'var(--text-2)' }}>
                    <Lock size={18} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                ) : <span aria-hidden="true" style={columnaStyle} />)}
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
      {enColumnas && <span role="status" className="sr-only">{cambio?.texto ?? ''}</span>}
    </div>
  )
}
