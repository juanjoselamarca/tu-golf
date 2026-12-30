'use client'

import { useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { botonDeOroStyle, campoGrandeStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { FormatoJuego } from '@/golf/core/rules'
import { NOMBRE_EQUIPO_MAX, nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { EQUIPOS_PARA_COMPETIR, puedeSumarEquipo } from '@/golf/ronda-libre/plantilla-de-jugadores'
import { nombreOJugadorN } from '@/lib/nombre-de-jugador'
import { destinoParaMover } from '../../hooks/equipos-del-formulario'
import { ID_DEL_CREADOR, type EquipoDeLaRonda, type RivalDelCreador } from '../../hooks/useFormularioDeRonda'
import { LineaConCambiar, botonDeTextoStyle } from './Seccion'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  formato: FormatoJuego
  equipos: EquipoDeLaRonda[]
  rivales: RivalDelCreador[]
  nombreDelCreador: string
  onAgregarEquipo: () => void
  onQuitarEquipo: (equipoIdx: number) => void
  onRenombrarEquipo: (equipoIdx: number, nombre: string) => void
  onMoverAlEquipo: (id: string) => void
}

/**
 * Los equipos, ya armados con la gente de la lista: una línea por equipo y «Cambiar» abre la hoja donde se corrige
 * (mover a alguien, renombrar, sumar o quitar un equipo rival). El usuario no reparte a nadie: el formulario arma los
 * equipos solo.
 */
export function SeccionEquipos(props: Props) {
  const [abierta, setAbierta] = useState(false)
  const totalJugadores = 1 + props.rivales.length
  const posicion = new Map(props.rivales.map((r, i) => [r.id, i]))
  const nombreDe = (id: string) => {
    if (id === ID_DEL_CREADOR) return props.nombreDelCreador || 'Tú'
    const idx = posicion.get(id)
    return nombreOJugadorN(idx != null ? props.rivales[idx]?.nombre : null, (idx ?? 0) + 2)
  }
  const resumen = (e: EquipoDeLaRonda, i: number) =>
    `${nombreVisibleDeEquipo(e.nombre, i)} · ${e.miembros.map(nombreDe).join(', ')}`
  const contraElPar = props.equipos.length < EQUIPOS_PARA_COMPETIR

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <LineaConCambiar onCambiar={() => setAbierta(true)} etiqueta="Cambiar los equipos">
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {props.equipos.map((e, i) => (
            <span key={i} style={{ color: 'var(--text)', fontWeight: i === 0 ? 600 : 500 }}>{resumen(e, i)}</span>
          ))}
          {contraElPar && <span>Juega contra el par. Con un rival hay ganador.</span>}
        </span>
      </LineaConCambiar>

      <BottomSheet
        abierto={abierta}
        onCerrar={() => setAbierta(false)}
        etiqueta="Equipos"
        pie={<button type="button" onClick={() => setAbierta(false)} style={botonDeOroStyle(true, false)}>Listo</button>}
      >
        <h2 style={{ margin: '0 0 16px', fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>Equipos</h2>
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
                const movimiento = posicion.has(id) ? destinoParaMover(props.formato, props.equipos, id) : null
                const texto = movimiento
                  ? movimiento.intercambiaCon
                    ? `Cambiar con ${nombreDe(movimiento.intercambiaCon)}`
                    : `Mover a ${nombreVisibleDeEquipo(props.equipos[movimiento.equipoIdx].nombre, movimiento.equipoIdx)}`
                  : null
                return (
                  <div key={id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 }}>
                    <span style={{ fontSize: FONT_SIZE.body, color: 'var(--text)' }}>{nombreDe(id)}</span>
                    {texto && (
                      <button type="button" onClick={() => props.onMoverAlEquipo(id)} style={{ ...botonDeTextoStyle, fontSize: FONT_SIZE.body }}>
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
      </BottomSheet>
    </div>
  )
}
