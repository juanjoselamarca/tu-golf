'use client'

import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { PasoDeJugadores } from '../../hooks/usePasoDeJugadores'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { CabeceraDeVista } from './CabeceraDeVista'
import { FichaDeJugador } from './FichaDeJugador'
import { PieDeVista } from './PieDeVista'
import { useBloqueosDeLaFicha } from './useBloqueosDeLaFicha'

/** El invitado nuevo antes de entrar a la ronda: nada se agrega hasta «Agregar a …». */
export function VistaFichaDelInvitado({ nueva, nav, paso2: { agregar } }: { nueva: NuevaRonda; nav: Navegacion; paso2: PasoDeJugadores }) {
  const [porCorregir, onBloquea] = useBloqueosDeLaFicha()
  const { invitado } = agregar
  if (!invitado) return null
  return (
    <>
      <CabeceraDeVista titulo="Sin cuenta" onVolver={nav.cerrar} />
      <FichaDeJugador key={invitado.id} jugador={invitado} nueva={nueva} onCambio={agregar.cambiarInvitado} onBloquea={onBloquea} enfocar />
      <PieDeVista
        cta={{ texto: agregar.textoDeAgregarInvitado, habilitado: !porCorregir, problema: null }}
        onSeguir={() => { if (agregar.confirmar()) nav.volverA('paso2') }}
      />
    </>
  )
}
