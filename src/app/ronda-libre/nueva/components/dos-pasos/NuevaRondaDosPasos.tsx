'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import { puedeMostrar } from '../../hooks/hojas-de-la-vista'
import { usePasoDeJugadores, type PasoDeJugadores } from '../../hooks/usePasoDeJugadores'
import { useValorDeLaTimba, type ValorDeLaTimba } from '../../hooks/useValorDeLaTimba'
import { useVistaDeNuevaRonda, type Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import type { Vista } from '../../hooks/navegacion-de-nueva-ronda'
import { colores } from '../estilos'
import { CabeceraDeVista } from './CabeceraDeVista'
import { PasoCancha } from './PasoCancha'
import { PasoJugadores } from './PasoJugadores'
import { TarjetaDeCancha } from './TarjetaDeCancha'
import { VistaAgregarJugador } from './VistaAgregarJugador'
import { VistaCancha } from './VistaCancha'
import { VistaFichaDelInvitado } from './VistaFichaDelInvitado'
import { VistaMasFormatos } from './VistaMasFormatos'
import { VistaSkins } from './VistaSkins'
import { VistaTimba } from './VistaTimba'

interface PropsDeVista {
  nueva: NuevaRonda
  nav: Navegacion
  paso2: PasoDeJugadores
  valorTimba: ValorDeLaTimba
}

const VISTAS: Record<Vista, (p: PropsDeVista) => React.ReactNode> = {
  // Las ayudas son de quien nunca creó una; sin saberlo (`null`), no van.
  paso1: p => <PasoCancha {...p} conAyuda={p.nueva.yaCreoUnaRonda === false} />,
  cancha: p => <VistaCancha {...p} />,
  mas: p => <VistaMasFormatos {...p} />,
  timba: p => <VistaTimba {...p} />,
  skins: p => <VistaSkins {...p} />,
  paso2: p => <PasoJugadores {...p} />,
  agregar: p => <VistaAgregarJugador {...p} />,
  ficha: p => <VistaFichaDelInvitado {...p} />,
}

/**
 * «Nueva ronda» en dos pasos: elige qué vista se dibuja. El formulario es el mismo `useNuevaRonda` de la pantalla
 * clásica y vive en la página, así que cambiar de vista (o de pantalla) no pierde nada de lo elegido.
 */
export function NuevaRondaDosPasos({ nueva }: { nueva: NuevaRonda }) {
  const paso2 = usePasoDeJugadores(nueva)
  const valorTimba = useValorDeLaTimba(nueva)
  const nav = useVistaDeNuevaRonda({
    entrada: nueva.entrada,
    puedeMostrar: (v, h) => puedeMostrar({
      ...nueva, hayFicha: paso2.hayFicha, hayEquipos: paso2.porEquipos.hay, hayHcpDelEquipo: paso2.porEquipos.hayHcp, hayValorDeTimba: valorTimba.hay,
    }, v, h),
    puedeEstar: paso2.puedeEstar,
  })
  const { vista } = nav
  const raiz = useRef<HTMLDivElement>(null)
  const anterior = useRef(vista)
  const { marcarPaso2 } = nueva
  useEffect(() => { if (vista === 'paso2') marcarPaso2() }, [vista, marcarPaso2])

  // Otra vista es como otra página: abre desde arriba y el lector de pantalla lee su título. Si la vista ya puso el cursor
  // en algo suyo (el buscador de canchas), se queda ahí.
  useEffect(() => {
    if (anterior.current === vista) return
    anterior.current = vista
    window.scrollTo({ top: 0 })
    if (!raiz.current?.contains(document.activeElement)) raiz.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [vista])

  return (
    <div ref={raiz} data-vista={vista} className="nueva-ronda-dos-pasos" inert={nueva.creando} style={fondoStyle}>
      <div style={columnaStyle}>{VISTAS[vista]({ nueva, nav, paso2, valorTimba })}</div>
    </div>
  )
}

/** Lo que se ve mientras se confirma qué pantalla toca: el comienzo del paso 1, con la cancha cargando. */
export function AbriendoNuevaRonda() {
  return (
    <div className="nueva-ronda-dos-pasos" style={fondoStyle}>
      <div style={columnaStyle}>
        <CabeceraDeVista titulo="Nueva ronda" />
        <TarjetaDeCancha cancha="" cargando onAbrir={() => {}} />
      </div>
    </div>
  )
}

const fondoStyle: CSSProperties = { background: colores.fondo, flex: '1 0 auto', padding: '8px 16px 0', display: 'flex', flexDirection: 'column' }
const columnaStyle: CSSProperties = { width: '100%', maxWidth: 600, margin: '0 auto', flex: '1 0 auto', display: 'flex', flexDirection: 'column', gap: 16 }
