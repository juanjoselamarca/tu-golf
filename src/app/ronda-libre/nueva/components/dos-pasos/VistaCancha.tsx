'use client'

import CourseSelector from '@/components/CourseSelector'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { RondasRecientes } from '../RondasRecientes'
import { CabeceraDeVista } from './CabeceraDeVista'

/** El buscador de canchas de siempre (favoritas, clubes, cancha escrita a mano), con «Tus últimas rondas» debajo. */
export function VistaCancha({ nueva, nav }: { nueva: NuevaRonda; nav: Navegacion }) {
  return (
    <>
      <CabeceraDeVista titulo="Cancha" onVolver={nav.cerrar} />
      <CourseSelector
        conNombreOficial
        // Quien cambia la cancha viene a escribir. Sin cancha no: el teclado taparía «Tus últimas rondas», el toque más corto.
        enfocarAlAbrir={!!nueva.form.cancha}
        bajoElBuscador={<RondasRecientes rondas={nueva.creador.rondasRecientes} onRepetir={r => { nueva.repetir.repetir(r); nav.cerrar() }} />}
        onSelect={c => { nueva.elegirCancha({ id: c.id, nombre: c.nombre }); nav.cerrar() }}
      />
    </>
  )
}
