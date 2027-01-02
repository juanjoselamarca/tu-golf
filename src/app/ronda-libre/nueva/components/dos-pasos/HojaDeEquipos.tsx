'use client'

import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { FONT_SIZE } from '@/lib/font-size'
import { nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { BottomSheet } from '@/components/ui/BottomSheet'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { EquiposDelPaso2 } from '../../hooks/useEquiposDelPaso2'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { ArreglarEquipos } from '../pantalla/ArreglarEquipos'
import { botonDeTextoStyle } from '../pantalla/Seccion'
import { tituloDeHojaStyle } from './estilos-de-hoja'

const accionStyle: React.CSSProperties = {
  ...botonDeTextoStyle, fontSize: FONT_SIZE.body, flex: '0 1 auto', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
}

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
        enColumnas
        formato={form.formato}
        equipos={form.equipos}
        rivales={form.rivales}
        nombreDelCreador={creador.nombre}
        onAgregarEquipo={nueva.agregarEquipo}
        onQuitarEquipo={nueva.quitarEquipo}
        onRenombrarEquipo={form.renombrarEquipo}
        onMoverAlEquipo={nueva.moverAlEquipo}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0 12px', margin: '12px -4px 8px' }}>
        {reparto && (
          <button type="button" onClick={reparto === 'juntar' ? nueva.juntarEquipos : nueva.repartirEquipos} style={accionStyle}>
            {reparto === 'juntar' ? 'Juntar en un equipo' : 'Separar en dos equipos'}
          </button>
        )}
        {form.equipos.map((e, i) => i > 0 && (
          <button key={i} type="button" onClick={() => nueva.quitarEquipo(i)} style={{ ...accionStyle, color: 'var(--error-fg)' }}>
            Quitar {nombreVisibleDeEquipo(e.nombre, i)}
          </button>
        ))}
      </div>
    </BottomSheet>
  )
}
