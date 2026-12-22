import type { DondeSeArregla } from '@/lib/data/tournaments/para-jugar'
import type { PestanaDelPanel } from './usePestanaDelPanel'

export interface DestinosDeLaFila {
  irA: (p: PestanaDelPanel) => void
  /** La edición del torneo (`rutaEditarTorneo`). */
  editar: () => void
  /** Abre la pantalla «Matches» (pantalla 7); null = no hay propuesta (se armó en otro teléfono): se va a Grupos. */
  abrirPropuesta: (() => void) | null
}

/**
 * Adónde lleva una fila de «Para jugar», toque desde el panel o «Elegir» desde Revisar e iniciar. UNA regla para los
 * dos: la fila «Matches y anotadores» con propuesta abre la pantalla 7; sin propuesta, la pestaña Grupos.
 */
export function irALaFila(donde: DondeSeArregla, d: DestinosDeLaFila): void {
  if (donde === 'editar') d.editar()
  else if (donde === 'propuesta') {
    if (d.abrirPropuesta) d.abrirPropuesta()
    else d.irA('grupos')
  } else d.irA(donde)
}

/** «Elegir» en Revisar e iniciar: primero se cierra la hoja y después se va a la fila (la pantalla 7 queda encima). */
export function elegirDesdeRevisar(donde: DondeSeArregla, cerrarHoja: () => void, d: DestinosDeLaFila): void {
  cerrarHoja()
  irALaFila(donde, d)
}
