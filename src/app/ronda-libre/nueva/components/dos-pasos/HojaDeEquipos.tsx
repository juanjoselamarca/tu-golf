'use client'

import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { BottomSheet } from '@/components/ui/BottomSheet'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { EquiposDelPaso2 } from '../../hooks/useEquiposDelPaso2'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { ArreglarEquipos } from '../pantalla/ArreglarEquipos'
import { botonDeTextoStyle } from '../pantalla/Seccion'
import { tituloDeHojaStyle } from './estilos-de-hoja'

/** «Cambiar equipos»: la misma hoja de la pantalla de siempre, más juntar a todos en un equipo (o volver a dos). */
export function HojaDeEquipos({ nueva, nav, reparto }: { nueva: NuevaRonda; nav: Navegacion; reparto: EquiposDelPaso2['reparto'] }) {
  const { form, creador } = nueva
  return (
    <BottomSheet
      abierto={nav.hoja === 'equipos'}
      onCerrar={nav.cerrar}
      etiqueta="Equipos"
      pie={<button type="button" onClick={nav.cerrar} style={botonDeOroStyle(true, false)}>Listo</button>}
    >
      <h2 style={tituloDeHojaStyle}>Equipos</h2>
      <ArreglarEquipos
        parteLasFilas
        formato={form.formato}
        equipos={form.equipos}
        rivales={form.rivales}
        nombreDelCreador={creador.nombre}
        onAgregarEquipo={nueva.agregarEquipo}
        onQuitarEquipo={nueva.quitarEquipo}
        onRenombrarEquipo={form.renombrarEquipo}
        onMoverAlEquipo={nueva.moverAlEquipo}
      />
      {reparto && (
        <button type="button" onClick={reparto === 'juntar' ? nueva.juntarEquipos : nueva.repartirEquipos} style={{ ...botonDeTextoStyle, margin: '12px 0 8px -4px' }}>
          {reparto === 'juntar' ? 'Juntar en un equipo' : 'Separar en dos equipos'}
        </button>
      )}
    </BottomSheet>
  )
}
