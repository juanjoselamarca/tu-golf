'use client'

import { useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { EQUIPOS_PARA_COMPETIR } from '@/golf/ronda-libre/plantilla-de-jugadores'
import type { EquipoDeLaRonda } from '../../hooks/useFormularioDeRonda'
import { ArreglarEquipos, nombreDelIntegrante, type PropsDeEquipos } from './ArreglarEquipos'
import { LineaConCambiar } from './Seccion'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * Los equipos, ya armados con la gente de la lista: una línea por equipo y «Cambiar» abre la hoja donde se corrige
 * (mover a alguien, renombrar, sumar o quitar un equipo rival). El usuario no reparte a nadie: el formulario arma los
 * equipos solo.
 */
export function SeccionEquipos(props: PropsDeEquipos) {
  const [abierta, setAbierta] = useState(false)
  const resumen = (e: EquipoDeLaRonda, i: number) =>
    `${nombreVisibleDeEquipo(e.nombre, i)} · ${e.miembros.map(id => nombreDelIntegrante(props, id)).join(', ')}`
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
        <ArreglarEquipos {...props} />
      </BottomSheet>
    </div>
  )
}
